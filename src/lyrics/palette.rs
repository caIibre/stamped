use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Palette {
    pub text: String,
    pub highlight: String,
    pub secondary: String,
}

type Rgb = (f32, f32, f32);

fn rgb_to_hsl(r: f32, g: f32, b: f32) -> (f32, f32, f32) {
    let max = r.max(g).max(b);
    let min = r.min(g).min(b);
    let l = (max + min) / 2.0;
    if (max - min).abs() < 1e-5 {
        return (0.0, 0.0, l);
    }
    let d = max - min;
    let s = if l > 0.5 { d / (2.0 - max - min) } else { d / (max + min) };
    let h = if max == r {
        ((g - b) / d + if g < b { 6.0 } else { 0.0 }) / 6.0
    } else if max == g {
        ((b - r) / d + 2.0) / 6.0
    } else {
        ((r - g) / d + 4.0) / 6.0
    };
    (h, s, l)
}

fn hue_to_rgb(p: f32, q: f32, mut t: f32) -> f32 {
    if t < 0.0 {
        t += 1.0;
    }
    if t > 1.0 {
        t -= 1.0;
    }
    if t < 1.0 / 6.0 {
        return p + (q - p) * 6.0 * t;
    }
    if t < 0.5 {
        return q;
    }
    if t < 2.0 / 3.0 {
        return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
    }
    p
}

fn hsl_to_rgb(h: f32, s: f32, l: f32) -> Rgb {
    if s.abs() < 1e-5 {
        return (l, l, l);
    }
    let q = if l < 0.5 { l * (1.0 + s) } else { l + s - l * s };
    let p = 2.0 * l - q;
    let h = h.rem_euclid(1.0);
    (hue_to_rgb(p, q, h + 1.0 / 3.0), hue_to_rgb(p, q, h), hue_to_rgb(p, q, h - 1.0 / 3.0))
}

fn hex(rgb: Rgb) -> String {
    let f = |v: f32| (v.clamp(0.0, 1.0) * 255.0).round() as u8;
    format!("#{:02x}{:02x}{:02x}", f(rgb.0), f(rgb.1), f(rgb.2))
}


fn lin(v: f32) -> f32 {
    if v <= 0.04045 {
        v / 12.92
    } else {
        ((v + 0.055) / 1.055).powf(2.4)
    }
}

fn luminance(c: Rgb) -> f32 {
    0.2126 * lin(c.0) + 0.7152 * lin(c.1) + 0.0722 * lin(c.2)
}


pub fn contrast(a: Rgb, b: Rgb) -> f32 {
    let (la, lb) = (luminance(a), luminance(b));
    let (hi, lo) = if la > lb { (la, lb) } else { (lb, la) };
    (hi + 0.05) / (lo + 0.05)
}

#[cfg(test)]
fn parse_hex(s: &str) -> Rgb {
    let n = u32::from_str_radix(s.trim_start_matches('#'), 16).unwrap_or(0);
    (((n >> 16) & 255) as f32 / 255.0, ((n >> 8) & 255) as f32 / 255.0, (n & 255) as f32 / 255.0)
}


fn scrim_for(mean: Rgb) -> Rgb {
    let m = 0.16;
    (mean.0 * m, mean.1 * m, mean.2 * m)
}


fn guard(mut c: Rgb, bg: Rgb, min_ratio: f32) -> Rgb {
    let mut steps = 0;
    while contrast(c, bg) < min_ratio && steps < 40 {
        let (h, s, l) = rgb_to_hsl(c.0, c.1, c.2);
        c = hsl_to_rgb(h, (s * 0.96).max(0.0), (l + 0.015).min(0.985));
        steps += 1;
    }
    c
}


pub fn from_image(bytes: &[u8]) -> Option<Palette> {
    let img = image::load_from_memory(bytes).ok()?.thumbnail(64, 64).to_rgb8();
    const B: usize = 32;
    let n_buckets = B * B * B;
    let mut cnt = vec![0u32; n_buckets];
    let mut sum_r = vec![0.0f64; n_buckets];
    let mut sum_g = vec![0.0f64; n_buckets];
    let mut sum_b = vec![0.0f64; n_buckets];
    let mut mean = (0.0f32, 0.0f32, 0.0f32);
    let mut n = 0.0f32;
    let mut mean_h = (0.0f32, 0.0f32);
    for p in img.pixels() {
        let (r, g, b) = (p[0] as f32 / 255.0, p[1] as f32 / 255.0, p[2] as f32 / 255.0);
        mean.0 += r;
        mean.1 += g;
        mean.2 += b;
        n += 1.0;
        let (h, s, _l) = rgb_to_hsl(r, g, b);
        if s >= 0.08 {
            mean_h.0 += h.cos() * s;
            mean_h.1 += h.sin() * s;
        }
        let mx = p[0].max(p[1]).max(p[2]) as f32 / 255.0;
        let mn = p[0].min(p[1]).min(p[2]) as f32 / 255.0;
        let lum = (mx + mn) / 2.0;
        // Skip near-black and near-white pixels when looking for the cover colour.
        if lum < 0.05 || lum > 0.965 {
            continue;
        }
        let idx = (((p[0] >> 3) as usize) << 10) | (((p[1] >> 3) as usize) << 5) | ((p[2] >> 3) as usize);
        cnt[idx] += 1;
        sum_r[idx] += p[0] as f64;
        sum_g[idx] += p[1] as f64;
        sum_b[idx] += p[2] as f64;
    }
    if n <= 0.0 {
        return None;
    }
    mean.0 /= n;
    mean.1 /= n;
    mean.2 /= n;
    let bg = scrim_for(mean);

    // Most-used colour: the bucket with the largest pixel count.
    let mut dom: Option<usize> = None;
    let mut dom_count = 0u32;
    for (i, &c) in cnt.iter().enumerate() {
        if c > dom_count {
            dom_count = c;
            dom = Some(i);
        }
    }
    let fallback = |tint_h: f32| Palette {
        text: hex(guard(hsl_to_rgb(tint_h, 0.04, 0.94), bg, 9.0)),
        highlight: hex(guard(hsl_to_rgb(tint_h, 0.04, 0.86), bg, 5.0)),
        secondary: "#ffffff".into(),
    };

    let Some(dk) = dom else {
        let (mh, ms, _ml) = rgb_to_hsl(mean.0, mean.1, mean.2);
        let tint_h = if ms > 0.02 {
            mh
        } else if mean_h.0.abs() + mean_h.1.abs() > 0.0001 {
            mean_h.1.atan2(mean_h.0) / (2.0 * std::f32::consts::PI)
        } else {
            0.08
        };
        return Some(fallback(tint_h));
    };

    let total: u32 = cnt.iter().sum();
    let dc = cnt[dk] as f64;
    let dom_rgb = ((sum_r[dk] / dc / 255.0) as f32, (sum_g[dk] / dc / 255.0) as f32, (sum_b[dk] / dc / 255.0) as f32);
    let (dh, ds, dl) = rgb_to_hsl(dom_rgb.0, dom_rgb.1, dom_rgb.2);

    // Vibrant colour: the most vivid bucket that still covers enough of the art.
    let mut vib: Option<(f32, f32, f32)> = None;
    let mut vib_score = 0.0f32;
    let need = (total as f32 * 0.004).max(6.0);
    for (i, &c) in cnt.iter().enumerate() {
        if c == 0 || (c as f32) < need {
            continue;
        }
        let cf = c as f64;
        let r = (sum_r[i] / cf / 255.0) as f32;
        let g = (sum_g[i] / cf / 255.0) as f32;
        let b = (sum_b[i] / cf / 255.0) as f32;
        let (h, s, l) = rgb_to_hsl(r, g, b);
        if s < 0.32 || l < 0.20 || l > 0.86 {
            continue;
        }
        let score = s * (0.45 + 0.55 * (c as f32 / dom_count as f32).sqrt());
        if score > vib_score {
            vib_score = score;
            vib = Some((h, s, l));
        }
    }

    let text = guard(hsl_to_rgb(dh, (ds * 0.5).clamp(0.03, 0.20), 0.94), bg, 8.0);
    let dom_usable = ds >= 0.12 && dl >= 0.12 && dl <= 0.92;
    let hl = if dom_usable {
        hsl_to_rgb(dh, (ds * 1.25 + 0.12).clamp(0.42, 0.95), dl.clamp(0.56, 0.72))
    } else if let Some((vh, vs, vl)) = vib {
        hsl_to_rgb(vh, (vs * 1.25 + 0.12).clamp(0.42, 0.95), vl.clamp(0.56, 0.72))
    } else {
        hsl_to_rgb(dh, 0.04, 0.86)
    };
    let hl = guard(hl, bg, 5.0);
    Some(Palette { text: hex(text), highlight: hex(hl), secondary: "#ffffff".into() })
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{DynamicImage, ImageFormat, Rgb, RgbImage};
    use std::io::Cursor;

    fn png_of(w: u32, h: u32, px: impl Fn(u32, u32) -> [u8; 3]) -> Vec<u8> {
        let mut img = RgbImage::new(w, h);
        for (x, y, p) in img.enumerate_pixels_mut() {
            *p = Rgb(px(x, y));
        }
        let mut buf = Cursor::new(Vec::new());
        DynamicImage::ImageRgb8(img).write_to(&mut buf, ImageFormat::Png).unwrap();
        buf.into_inner()
    }

    #[test]
    fn hue_roundtrip_is_stable() {
        let (h, s, l) = rgb_to_hsl(0.95, 0.3, 0.35);
        let (r, g, b) = hsl_to_rgb(h, s, l);
        assert!((r - 0.95).abs() < 0.01 && (g - 0.3).abs() < 0.01 && (b - 0.35).abs() < 0.01);
    }

    #[test]
    fn black_cover_still_gives_readable_light_text() {
        let bytes = png_of(16, 16, |_, _| [0, 0, 0]);
        let pal = from_image(&bytes).expect("palette");
        let bg = (0.01, 0.01, 0.012);
        assert!(contrast(parse_hex(&pal.text), bg) >= 7.0, "text {} too dark", pal.text);
        assert!(contrast(parse_hex(&pal.highlight), bg) >= 4.5, "highlight {} too dark", pal.highlight);
        assert!(luminance(parse_hex(&pal.text)) > 0.6);
    }

    #[test]
    fn vivid_cover_drives_the_highlight_hue() {
        let bytes = png_of(16, 16, |_, _| [30, 80, 220]);
        let pal = from_image(&bytes).expect("palette");
        let hl = parse_hex(&pal.highlight);
        let text = parse_hex(&pal.text);
        assert!(hl.2 > hl.0 + 0.15, "highlight should stay blue: {}", pal.highlight);
        assert!(contrast(text, (0.02, 0.02, 0.03)) >= 8.0, "text contrast {}", pal.text);
        assert!(contrast(hl, (0.02, 0.02, 0.03)) >= 5.0, "highlight contrast {}", pal.highlight);
    }

    #[test]
    fn dark_neutral_cover_gets_neutral_highlight() {
        let bytes = png_of(16, 16, |_, _| [22, 21, 20]);
        let pal = from_image(&bytes).expect("palette");
        let hl = parse_hex(&pal.highlight);
        let spread = (hl.0.max(hl.1).max(hl.2)) - (hl.0.min(hl.1).min(hl.2));
        assert!(spread < 0.08, "highlight should stay neutral, got {}", pal.highlight);
        assert!(luminance(hl) > 0.55, "highlight should be light, got {}", pal.highlight);
    }

    #[test]
    fn near_black_coloured_cover_is_lifted() {
        let bytes = png_of(16, 16, |_, _| [6, 10, 26]);
        let pal = from_image(&bytes).expect("palette");
        let bg = (0.01, 0.01, 0.012);
        assert!(contrast(parse_hex(&pal.text), bg) >= 8.0);
        assert!(contrast(parse_hex(&pal.highlight), bg) >= 5.0);
    }
}
