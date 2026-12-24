pub struct StyleDef {
    pub id: &'static str,
    pub name: &'static str,
    pub mac_only: bool,
}

/// All Stamped styles, in gallery order. 22 run everywhere; the three
/// Apple-only Native Design scenes are macOS only.
pub const STYLES: &[StyleDef] = &[
    StyleDef { id: "ship", name: "Ship", mac_only: false },
    StyleDef { id: "fisheye", name: "Fisheye", mac_only: false },
    StyleDef { id: "visual", name: "Visual", mac_only: false },
    StyleDef { id: "fisheye-visual", name: "Fisheye Visual", mac_only: false },
    StyleDef { id: "wall", name: "Wall", mac_only: false },
    StyleDef { id: "butter", name: "Butter", mac_only: false },
    StyleDef { id: "slot-machine", name: "Slot Machine", mac_only: false },
    StyleDef { id: "silk", name: "Silk", mac_only: false },
    StyleDef { id: "prism", name: "Prism", mac_only: false },
    StyleDef { id: "ticker", name: "Ticker", mac_only: false },
    StyleDef { id: "karaoke", name: "Karaoke", mac_only: false },
    StyleDef { id: "liner", name: "Liner", mac_only: false },
    StyleDef { id: "codestyle", name: "Codestyle", mac_only: false },
    StyleDef { id: "codestyle-visual", name: "Codestyle Visual", mac_only: false },
    StyleDef { id: "branches", name: "Branches", mac_only: false },
    StyleDef { id: "web", name: "Web", mac_only: false },
    StyleDef { id: "constellation", name: "Constellation", mac_only: false },
    StyleDef { id: "zine", name: "Zine", mac_only: false },
    StyleDef { id: "record", name: "Record", mac_only: false },
    StyleDef { id: "magnetic-rose", name: "Magnetic Rose", mac_only: false },
    StyleDef { id: "ripple", name: "Ripple", mac_only: false },
    StyleDef { id: "native-design", name: "Native Design", mac_only: false },
    StyleDef { id: "native-design-money", name: "Native Design Money", mac_only: true },
    StyleDef { id: "native-design-map", name: "Native Design Map", mac_only: true },
    StyleDef { id: "native-design-notifications", name: "Native Design Notifications", mac_only: true },
];

pub fn style_name(id: &str) -> Option<&'static str> {
    STYLES.iter().find(|s| s.id == id).map(|s| s.name)
}

pub fn is_known(id: &str) -> bool {
    STYLES.iter().any(|s| s.id == id)
}

pub fn available_on(platform: &str, id: &str) -> bool {
    match STYLES.iter().find(|s| s.id == id) {
        Some(s) => platform == "macos" || !s.mac_only,
        None => false,
    }
}
