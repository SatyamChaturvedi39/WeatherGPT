"""Helpers for cleaning text returned by LLM providers."""

import re

_THINK_BLOCK = re.compile(r"<think>.*?(?:</think>|$)", re.DOTALL | re.IGNORECASE)


def strip_reasoning(text: str) -> str:
    """
    Remove <think>...</think> reasoning blocks that reasoning models (e.g. Qwen3 on Groq)
    put in the reply by default. An unclosed block (reply cut off by max_tokens while
    still reasoning) is removed to the end, leaving an empty reply the caller can skip.
    """
    return _THINK_BLOCK.sub("", text or "").strip()
