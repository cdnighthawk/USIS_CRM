"""Grok AI service helpers for template-driven workflows."""
from __future__ import annotations

import json
from typing import Any, Dict, List, Optional

from jinja2 import StrictUndefined
from jinja2.sandbox import SandboxedEnvironment
from openai import OpenAI


class GrokAIService:
    """Service wrapper for rendering templates and invoking Grok chat completions."""

    def __init__(self, *, api_key: Optional[str], model: str) -> None:
        self.api_key = api_key
        self.model = model

    @property
    def configured(self) -> bool:
        return bool(self.api_key)

    def render_template(self, template_text: str, variables: Dict[str, Any]) -> str:
        env = SandboxedEnvironment(undefined=StrictUndefined, autoescape=False, trim_blocks=True, lstrip_blocks=True)
        template = env.from_string(template_text)
        return template.render(**variables)

    def complete(self, messages: List[Dict[str, str]], *, temperature: float = 0.1, max_tokens: int = 2200) -> str:
        if not self.api_key:
            raise RuntimeError('GROK_API_KEY is not configured')
        client = OpenAI(api_key=self.api_key, base_url='https://api.x.ai/v1')
        response = client.chat.completions.create(
            model=self.model,
            messages=messages,
            temperature=temperature,
            max_tokens=max_tokens,
        )
        return response.choices[0].message.content or ''

    @staticmethod
    def extract_json(raw_content: str) -> Optional[Dict[str, Any]]:
        text = (raw_content or '').strip()
        if not text:
            return None
        try:
            parsed = json.loads(text)
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return None
        return None
