"""
KUVHURA Theme Configuration System

Defines and applies unified branding, color schemes, and visual identity
across the KUVHURA dashboard, Google Sheets, and all UI components.

Theme Philosophy:
- Low-contrast, text-legible design for accessibility
- Falcon/Eagle/Fox motifs representing vigilance and analytical acuity
- Unified visual language across all platforms
- Professional yet engaging interface
"""

import json
from pathlib import Path
from typing import Dict, Any
from datetime import datetime


# ============================================================================
# THEME DEFINITIONS
# ============================================================================

class KUVHURATheme:
    """Central theme configuration for KUVHURA platform"""
    
    # Color Palette
    COLORS = {
        # Primary brand colors
        "primary_dark": "#1E293B",        # Deep slate (headers, accents)
        "primary_light": "#F8FAFC",       # Off-white (text on dark)
        "accent_gold": "#D4AF37",         # Gold (emphasis, links)
        "accent_orange": "#F97316",       # Orange (alerts, warnings)
        
        # Status indicators
        "status_healthy": "#10B981",      # Emerald green
        "status_warning": "#F59E0B",      # Amber
        "status_error": "#EF4444",        # Red
        "status_critical": "#991B1B",     # Dark red
        
        # Data visualization
        "chart_primary": "#0EA5E9",       # Sky blue
        "chart_secondary": "#8B5CF6",     # Purple
        "chart_tertiary": "#EC4899",      # Pink
        
        # Neutral palette
        "text_primary": "#1E293B",
        "text_secondary": "#64748B",
        "text_light": "#F8FAFC",
        "background_dark": "#0F172A",
        "background_light": "#F1F5F9",
        "border": "#E2E8F0",
    }
    
    # Typography
    TYPOGRAPHY = {
        "font_family": "Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        "heading_size": 24,
        "body_size": 14,
        "code_size": 12,
        "line_height": 1.6,
    }
    
    # Spacing
    SPACING = {
        "xs": 4,
        "sm": 8,
        "md": 16,
        "lg": 24,
        "xl": 32,
    }
    
    # Brand Motifs
    MOTIFS = {
        "primary": "falcon",      # Swift, vigilant hunter
        "secondary": "eagle",     # Soaring oversight
        "tertiary": "fox",        # Cunning analyst
    }
    
    # Component Themes
    COMPONENTS = {
        "header": {
            "background": COLORS["primary_dark"],
            "foreground": COLORS["primary_light"],
            "accent": COLORS["accent_gold"],
            "font_weight": "bold",
        },
        "button_primary": {
            "background": COLORS["accent_gold"],
            "foreground": COLORS["primary_dark"],
            "hover_background": "#E5C158",
        },
        "button_secondary": {
            "background": COLORS["primary_dark"],
            "foreground": COLORS["primary_light"],
            "border": COLORS["accent_gold"],
        },
        "card": {
            "background": COLORS["background_light"],
            "border": COLORS["border"],
            "shadow": "0 4px 6px rgba(0, 0, 0, 0.1)",
        },
        "modal": {
            "background": COLORS["primary_light"],
            "border": COLORS["border"],
            "overlay": "rgba(0, 0, 0, 0.5)",
        },
    }


def build_theme_config(out_path: str = "public/theme/kuvhura_crest_theme.json") -> Dict[str, Any]:
    """
    Build and persist KUVHURA theme configuration JSON
    
    Args:
        out_path: Output path for theme JSON file (default: public/theme/kuvhura_crest_theme.json)
    
    Returns:
        Theme configuration dictionary
    
    Example:
        >>> theme = build_theme_config()
        >>> print(theme["brand_emblem"]["motifs"])
        ['falcon', 'eagle', 'fox']
    """
    
    theme = {
        "metadata": {
            "name": "KUVHURA Crest Theme",
            "version": "2.0",
            "description": "Unified visual identity for KUVHURA platform",
            "created": datetime.now().isoformat(),
            "author": "Privilege Kandira",
        },
        "brand_emblem": {
            "motifs": KUVHURATheme.MOTIFS,
            "role": "unified_crest",
            "philosophy": "Vigilance, analytical acuity, and systematic oversight",
        },
        "colors": KUVHURATheme.COLORS,
        "typography": KUVHURATheme.TYPOGRAPHY,
        "spacing": KUVHURATheme.SPACING,
        "components": KUVHURATheme.COMPONENTS,
        "background": {
            "style": "low_contrast_subtle",
            "text_legibility_first": True,
            "accessibility_compliant": True,
        },
        "sheets": {
            "primary_sheet": "PolicyAdminMinistries",
            "dashboard_sheet": "Dashboard",
            "hotspot_sheet": "HotspotDiagnostics",
            "header_format": {
                "background": KUVHURATheme.COLORS["primary_dark"],
                "foreground": KUVHURATheme.COLORS["primary_light"],
                "font_weight": "bold",
            },
        },
        "ui_principles": [
            "Accessibility first: text legibility over decoration",
            "Professional yet engaging: maintains credibility while inviting exploration",
            "Consistent branding: unified identity across all platforms",
            "Data-focused: visual hierarchy emphasizes information over design",
            "Dark-mode default: reduces eye strain, improves focus",
        ],
    }
    
    # Create output directory if needed
    output_path = Path(out_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    
    # Write theme JSON
    output_path.write_text(json.dumps(theme, indent=2), encoding="utf-8")
    
    return theme


def load_theme_config(config_path: str = "public/theme/kuvhura_crest_theme.json") -> Dict[str, Any]:
    """
    Load KUVHURA theme configuration from JSON file
    
    Args:
        config_path: Path to theme JSON file
    
    Returns:
        Theme configuration dictionary
    
    Raises:
        FileNotFoundError: If config file doesn't exist
        json.JSONDecodeError: If config JSON is malformed
    """
    
    config_path = Path(config_path)
    
    if not config_path.exists():
        raise FileNotFoundError(f"Theme configuration not found at {config_path}")
    
    with open(config_path, "r", encoding="utf-8") as f:
        theme = json.load(f)
    
    return theme


def get_color(color_key: str) -> str:
    """
    Get a color from the theme palette
    
    Args:
        color_key: Key from COLORS dictionary (e.g., "primary_dark", "accent_gold")
    
    Returns:
        Hex color code
    
    Example:
        >>> get_color("primary_dark")
        '#1E293B'
    """
    return KUVHURATheme.COLORS.get(color_key, "#1E293B")


def get_component_theme(component_name: str) -> Dict[str, str]:
    """
    Get theme configuration for a specific UI component
    
    Args:
        component_name: Component name (e.g., "header", "button_primary", "card")
    
    Returns:
        Component theme dictionary
    
    Example:
        >>> get_component_theme("button_primary")
        {'background': '#D4AF37', 'foreground': '#1E293B', 'hover_background': '#E5C158'}
    """
    return KUVHURATheme.COMPONENTS.get(component_name, {})


def apply_theme_to_dict(data: Dict[str, Any], theme_key: str = "theme") -> Dict[str, Any]:
    """
    Inject theme configuration into a data dictionary (useful for JSON responses)
    
    Args:
        data: Dictionary to augment
        theme_key: Key under which to store theme
    
    Returns:
        Dictionary with theme injected
    
    Example:
        >>> data = {"components": [...]}
        >>> themed = apply_theme_to_dict(data)
        >>> themed["theme"]["colors"]
    """
    data[theme_key] = {
        "colors": KUVHURATheme.COLORS,
        "components": KUVHURATheme.COMPONENTS,
    }
    return data


if __name__ == "__main__":
    # Build and display theme
    print("Building KUVHURA Theme Configuration...")
    theme = build_theme_config()
    
    print("\n✅ Theme Configuration Built:")
    print(f"   - Motifs: {', '.join(theme['brand_emblem']['motifs'])}")
    print(f"   - Primary Color: {theme['colors']['primary_dark']}")
    print(f"   - Accent Color: {theme['colors']['accent_gold']}")
    print(f"   - Primary Sheet: {theme['sheets']['primary_sheet']}")
    print(f"\n📄 Saved to: public/theme/kuvhura_crest_theme.json")
