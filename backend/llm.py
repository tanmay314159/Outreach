"""
All LLM calls go through ask_llm_json(), which spreads them across several free-tier models.

Each provider limits requests per model (per minute and per day), so instead of relying on one
model we try a list in order. A model that is rate-limited, overloaded or failing is put on a
cooldown (as long as the provider asks, when it says) and the next model is tried.

Configure the order with LLM_MODELS in .env, as comma-separated litellm model names, e.g.
    LLM_MODELS=groq/openai/gpt-oss-120b,gemini/gemini-3.5-flash-lite
Models whose provider has no API key set are skipped.
"""
import asyncio
import contextvars
import json
import os
import re
import time
from typing import Any, Dict, List, Optional

import litellm
from dotenv import load_dotenv

load_dotenv()
litellm.suppress_debug_info = True

DEFAULT_MODELS = [
    "groq/openai/gpt-oss-120b",
    "gemini/gemini-3.5-flash-lite",
    "gemini/gemini-3.1-flash-lite",
    "groq/qwen/qwen3.8-27b",
    "groq/openai/gpt-oss-20b",
]

PROVIDER_KEYS = {"groq": "GROQ_API_KEY", "gemini": "GEMINI_API_KEY"}

# If every model is cooling down, wait for the first one to free up when that's at most this long.
MAX_WAIT_SECONDS = 25


class LLMUnavailableError(Exception):
    """Every configured model failed or is out of quota."""


def configured_models() -> List[str]:
    raw = os.getenv("LLM_MODELS", "").strip()
    models = [m.strip() for m in raw.split(",") if m.strip()] if raw else list(DEFAULT_MODELS)
    if not raw and os.getenv("GEMINI_MODEL"):
        # Older single-model setting: keep it in the rotation.
        legacy = f"gemini/{os.getenv('GEMINI_MODEL')}"
        if legacy not in models:
            models.insert(1, legacy)
    available = []
    for m in models:
        key = PROVIDER_KEYS.get(m.split("/", 1)[0])
        if key is None or os.getenv(key):
            available.append(m)
    return available


# --- per-request usage tracking (shown in the search stats) ---
_usage: contextvars.ContextVar[Optional[Dict[str, Any]]] = contextvars.ContextVar("llm_usage", default=None)


def start_usage_tracking() -> Dict[str, Any]:
    usage = {"calls": 0, "failed": 0, "models": {}}
    _usage.set(usage)
    return usage


def _record(model: str, ok: bool) -> None:
    usage = _usage.get()
    if usage is None:
        return
    if ok:
        usage["calls"] += 1
        usage["models"][model] = usage["models"].get(model, 0) + 1
    else:
        usage["failed"] += 1


# --- cooldowns, shared by all requests in this process ---
_cooldown_until: Dict[str, float] = {}


def _retry_after(message: str) -> float:
    """Seconds the provider asked us to wait, e.g. 'retry in 3.1s' or 'try again in 1m2.5s'."""
    m = re.search(r"(?:retry|try again) in (?:(\d+)m)?([\d.]+)s", message)
    if m:
        return float(m.group(1) or 0) * 60 + float(m.group(2)) + 1
    return 20.0


def _cooldown_for(error: Exception) -> float:
    message = str(error)
    if isinstance(error, litellm.RateLimitError):
        if re.search(r"per ?day|PerDay|RPD|TPD", message, re.IGNORECASE):
            return 3600.0  # daily quota: check again in an hour
        return _retry_after(message)
    if isinstance(error, (litellm.NotFoundError, litellm.AuthenticationError, litellm.PermissionDeniedError)):
        return 3600.0  # retired model or bad key
    if isinstance(error, litellm.BadRequestError):
        return 0.0  # this prompt didn't suit the model (e.g. too long); others may still take it
    return 30.0  # overloaded, timeout, connection or server error


def _parse_json(content: str) -> Any:
    content = (content or "").strip()
    if content.startswith("```"):
        content = content.split("\n", 1)[1] if "\n" in content else content[3:]
    if content.endswith("```"):
        content = content[:-3]
    content = content.strip()
    try:
        return json.loads(content)
    except json.JSONDecodeError:
        # Some models wrap the JSON in a sentence; take the outermost object.
        start, end = content.find("{"), content.rfind("}")
        if start != -1 and end > start:
            return json.loads(content[start : end + 1])
        raise


async def ask_llm_json(prompt: str, timeout: float = 60) -> Any:
    """Send a prompt to the first available model and return its parsed JSON answer."""
    models = configured_models()
    if not models:
        raise LLMUnavailableError("No AI model is configured: set GROQ_API_KEY or GEMINI_API_KEY in .env.")

    last_errors: List[str] = []
    for round_ in range(2):
        for model in models:
            if _cooldown_until.get(model, 0) > time.time():
                continue
            try:
                response = await litellm.acompletion(
                    model=model,
                    messages=[{"role": "user", "content": prompt}],
                    response_format={"type": "json_object"},
                    timeout=timeout,
                    num_retries=0,
                )
                data = _parse_json(response.choices[0].message.content)
                _record(model, ok=True)
                return data
            except (json.JSONDecodeError, ValueError, TypeError) as e:
                _record(model, ok=False)
                last_errors.append(f"{model}: unreadable answer ({e})")
            except Exception as e:
                _record(model, ok=False)
                wait = _cooldown_for(e)
                if wait:
                    _cooldown_until[model] = time.time() + wait
                last_errors.append(f"{model}: {type(e).__name__}")
                print(f"LLM {model} failed ({type(e).__name__}); cooling down {wait:.0f}s")

        if round_ == 0:
            # Everything is busy. If a model frees up soon, wait for it once.
            soonest = min((_cooldown_until.get(m, 0) for m in models), default=0) - time.time()
            if 0 < soonest <= MAX_WAIT_SECONDS:
                await asyncio.sleep(soonest)
                continue
        break

    raise LLMUnavailableError(
        "All AI models are busy or out of free quota right now. Wait a minute and try again. "
        f"({'; '.join(last_errors[-4:]) or 'all models cooling down'})"
    )
