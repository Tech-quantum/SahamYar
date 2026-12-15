"""Scope Codal searches to the company itself (exclude subsidiaries).

Run from ~/SahamYar/repo-check/backend:  python patch_childs.py
Idempotent: refuses to run twice; fails loudly if an anchor is not found.
"""
from pathlib import Path

CLIENT = Path("app/providers/codal_client.py")
SERVICE = Path("app/services/financial_service.py")


def must_replace(text, old, new, count=1):
    found = text.count(old)
    if found != count:
        raise SystemExit(
            f"ABORT: expected {count} match(es), found {found} for:\n{old}"
        )
    return text.replace(old, new)


client = CLIENT.read_text(encoding="utf-8")
if "include_children" in client:
    raise SystemExit("Already patched: codal_client.py")

client = must_replace(
    client,
    "        symbol: str,\n        page: int = 1,\n    ) -> dict[str, Any]:\n"
    '        """Search Codal letters/reports for a symbol (one page, 20 rows)."""\n',
    "        symbol: str,\n        page: int = 1,\n        include_children: bool = True,\n"
    "    ) -> dict[str, Any]:\n"
    '        """Search Codal letters/reports for a symbol (one page, 20 rows).\n\n'
    "        With include_children=True Codal also returns reports of subsidiary\n"
    "        companies under the parent symbol; use False for the company itself.\n"
    '        """\n',
)
client = must_replace(
    client,
    '            raise ValueError("page must be a positive integer.")\n',
    '            raise ValueError("page must be a positive integer.")\n'
    "        if not isinstance(include_children, bool):\n"
    '            raise ValueError("include_children must be a boolean.")\n',
)
client = must_replace(
    client,
    '            "Childs": "true",\n',
    '            "Childs": "true" if include_children else "false",\n',
)
CLIENT.write_text(client, encoding="utf-8")

service = SERVICE.read_text(encoding="utf-8")
service = must_replace(
    service,
    "self.client.search_letters(symbol, page=page)",
    "self.client.search_letters(\n            symbol, page=page, include_children=False\n        )",
    count=2,
)
SERVICE.write_text(service, encoding="utf-8")
print("OK: patched codal_client.py and financial_service.py")

