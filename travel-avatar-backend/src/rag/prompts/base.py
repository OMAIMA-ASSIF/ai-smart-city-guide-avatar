"""Structure commune des prompts : mêmes sections, dans le même ordre, pour chaque langue."""

SECTIONS = ("persona", "style", "noise", "tools", "citation", "ignorance",
            "itinerary", "recognition", "map")


def build_prompt(parts: dict[str, str]) -> str:
    return "\n\n".join(parts[name].strip() for name in SECTIONS)
