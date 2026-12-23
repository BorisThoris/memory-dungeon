//! Holds the rooms to the TypeScript game: every frame `rust/parity/record-rooms.capture.ts` recorded, composed again
//! and compared draw for draw. Ignored in a bare `cargo test`, which has no corpus; `rust/parity/rooms.sh` records one
//! and runs this. `ROOMS_BREAK=1` nudges the depth, to show the comparison can fail.

use md_render::rooms::draw::*;
use md_render::rooms::gold::Shower;
use md_render::rooms::*;
use serde_json::Value;
use std::io::BufRead;

/// `sceneHash` takes the fraction of a sine times 43758, so the last bits of two sine functions show up here.
const TOLERANCE: f64 = 1e-7;

fn realm(name: &str) -> Realm {
    match RoomId::from_name(name) {
        Some(RoomId::Realm(r)) => r,
        _ => panic!("no realm {name}"),
    }
}

fn number(v: &Value) -> f64 {
    v.as_f64().unwrap_or_else(|| panic!("not a number: {v}"))
}

fn input_of(frame: &Value) -> RoomInput {
    let text = |key: &str| frame[key].as_str().map(str::to_string);
    RoomInput {
        room: RoomId::from_name(frame["room"].as_str().unwrap()),
        weather: frame["weather"].as_str().map(realm),
        depth: number(&frame["depth"]) + if std::env::var_os("ROOMS_BREAK").is_some() { 0.001 } else { 0.0 },
        surge: number(&frame["surge"]),
        tier: match frame["tier"].as_str().unwrap() {
            "full" => Tier::Full,
            "lean" => Tier::Lean,
            _ => Tier::Still,
        },
        base: 0.42,
        run_seed: 4242.0,
        drift: frame["drift"].as_object().map(|d| {
            let tone = match d["tone"].as_str().unwrap() {
                "ember" => DriftTone::Ember,
                "spore" => DriftTone::Spore,
                _ => DriftTone::Bubble,
            };
            (tone, number(&d["ash"]))
        }),
        miss: text("miss"),
        freeze: None,
        boss_event: text("bossEvent"),
        peril: frame["peril"].as_bool().unwrap(),
        gold: frame["gold"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| Shower { key: s["key"].as_str().unwrap().into(), coins: number(&s["coins"]), slot: number(&s["slot"]) as usize })
            .collect(),
    }
}

/// The numbers and words of a draw, by the TS field they stand for. Defaults are written out on both sides.
type Fields = Vec<(&'static str, Result<f64, String>)>;

fn blend_name(b: Blend) -> String {
    match b {
        Blend::Over => "source-over",
        Blend::Lighter => "lighter",
        Blend::Screen => "screen",
    }
    .into()
}

fn source_file(src: Source) -> String {
    match src {
        Source::Base(r) => format!("bg-gameplay-realm-{}-v1-base.webp", r.name()),
        Source::Glow(r, f) | Source::GlowBlurred(r, f) => format!("bg-gameplay-realm-{}-v1-glow-{f}.webp", r.name()),
        Source::Part(r, p) => format!("bg-gameplay-realm-{}-v1-sprite-{p}.webp", r.name()),
        Source::Ambient(_) => "ambient-v1.webp".into(),
        Source::Coin => "gold-coin-v1-sprite-turn.webp".into(),
    }
}

fn ours(draw: &Draw) -> Fields {
    let mut f: Fields = vec![("id", Err(draw.id().into())), ("alpha", Ok(draw.alpha()))];
    match draw {
        Draw::Image(d) => {
            f.push(("blend", Err(blend_name(d.blend))));
            f.push(("src", Err(source_file(d.src))));
            let cell = if let Source::Ambient(c) = d.src { [c.def().1 as f64, c.def().2 as f64] } else { [0.0; 2] };
            let blur = if let Source::GlowBlurred(..) = d.src { 4.0 } else { 0.0 };
            for (name, v) in [
                ("rect.x", d.rect.x),
                ("rect.y", d.rect.y),
                ("rect.w", d.rect.w),
                ("rect.h", d.rect.h),
                ("cropUv.x", d.crop.x),
                ("cropUv.y", d.crop.y),
                ("cropUv.w", d.crop.w),
                ("cropUv.h", d.crop.h),
                ("crop.x", cell[0]),
                ("crop.y", cell[1]),
                ("frame.index", d.frame.0 as f64),
                ("frame.count", d.frame.1 as f64),
                ("rotate", d.rotate),
                ("scaleX", d.scale_x),
                ("scaleY", d.scale_y),
                ("depth", d.depth),
                ("brightness", d.brightness),
                ("blurPx", blur),
            ] {
                f.push((name, Ok(v)));
            }
        }
        Draw::Glow(d) => {
            f.push(("blend", Err(blend_name(d.blend))));
            for (name, v) in [("cx", d.cx), ("cy", d.cy), ("rx", d.rx), ("ry", d.ry)] {
                f.push((name, Ok(v)));
            }
            // The gradient as it looks: its colour's strength at eleven places from the centre to the rim.
            for i in 0..=10 {
                let r = i as f64 / 10.0;
                let [a, b, c] = d.stops;
                f.push(("stop", Ok(if r <= d.mid { a + (b - a) * r / d.mid } else { b + (c - b) * (r - d.mid) / (1.0 - d.mid) })));
            }
            f.extend(d.color.iter().map(|c| ("color", Ok(*c as f64))));
        }
        Draw::Fog(d) => {
            f.push(("blend", Err("lighter".into())));
            for b in &d.banks {
                f.extend([b.offset_x, b.offset_y, b.tile_w, b.tile_h, b.alpha].map(|v| ("bank", Ok(v))));
            }
            f.extend(d.band.iter().map(|v| ("band", Ok(*v))));
        }
        Draw::Line(d) => {
            f.push(("blend", Err(blend_name(d.blend))));
            f.push(("width", Ok(d.width)));
            f.extend(d.color.iter().map(|c| ("color", Ok(*c as f64))));
            match &d.strokes {
                Strokes::Path(points) => f.extend(points.iter().flatten().map(|v| ("point", Ok(*v)))),
                Strokes::Segments(s) => f.extend(s.iter().flatten().flatten().map(|v| ("segment", Ok(*v)))),
            }
        }
    }
    f
}

/// The colour and alpha of `rgb(..)`, `rgba(..)` or `#rrggbb`.
fn css(color: &str) -> [f64; 4] {
    if let Some(hex) = color.strip_prefix('#') {
        let v = u32::from_str_radix(hex, 16).unwrap();
        return [(v >> 16) as f64, (v >> 8 & 255) as f64, (v & 255) as f64, 1.0];
    }
    let inner = &color[color.find('(').unwrap() + 1..color.len() - 1];
    let v: Vec<f64> = inner.split(',').map(|n| n.trim().parse().unwrap()).collect();
    [v[0], v[1], v[2], v.get(3).copied().unwrap_or(1.0)]
}

fn theirs(draw: &Value) -> Fields {
    let or = |v: &Value, d: f64| v.as_f64().unwrap_or(d);
    let kind = draw["kind"].as_str().unwrap();
    let default_blend = if kind == "image" || kind == "line" { "source-over" } else { "lighter" };
    let mut f: Fields = vec![("id", Err(draw["id"].as_str().unwrap().into())), ("alpha", Ok(number(&draw["alpha"])))];
    f.push(("blend", Err(draw["blend"].as_str().unwrap_or(default_blend).into())));
    match kind {
        "image" => {
            f.push(("src", Err(draw["src"].as_str().unwrap().into())));
            for (group, names, defaults) in [
                ("rect", ["rect.x", "rect.y", "rect.w", "rect.h"], [0.0, 0.0, 1.0, 1.0]),
                ("cropUv", ["cropUv.x", "cropUv.y", "cropUv.w", "cropUv.h"], [0.0, 0.0, 1.0, 1.0]),
            ] {
                for ((name, key), d) in names.into_iter().zip(["x", "y", "w", "h"]).zip(defaults) {
                    f.push((name, Ok(or(&draw[group][key], d))));
                }
            }
            f.push(("crop.x", Ok(or(&draw["crop"]["x"], 0.0))));
            f.push(("crop.y", Ok(or(&draw["crop"]["y"], 0.0))));
            f.push(("frame.index", Ok(or(&draw["frame"]["index"], 0.0))));
            f.push(("frame.count", Ok(or(&draw["frame"]["count"], 1.0))));
            for (name, d) in [("rotate", 0.0), ("scaleX", 1.0), ("scaleY", 1.0), ("depth", 0.0)] {
                f.push((name, Ok(or(&draw[name], d))));
            }
            f.push(("brightness", Ok(or(&draw["filter"]["brightness"], 1.0))));
            f.push(("blurPx", Ok(or(&draw["filter"]["blurPx"], 0.0))));
        }
        "glow" => {
            for name in ["cx", "cy", "rx", "ry"] {
                f.push((name, Ok(number(&draw[name]))));
            }
            let stops: Vec<(f64, [f64; 4])> = draw["stops"].as_array().unwrap().iter().map(|s| (number(&s[0]), css(s[1].as_str().unwrap()))).collect();
            let points: Vec<(f64, f64)> = stops.iter().map(|(at, c)| (*at, c[3])).collect();
            f.extend((0..=10).map(|i| ("stop", Ok(clock::keyframes(i as f64 / 10.0, &points)))));
            f.extend(stops[0].1[..3].iter().map(|c| ("color", Ok(*c))));
        }
        "fog" => {
            for b in draw["banks"].as_array().unwrap() {
                f.extend(["offsetX", "offsetY", "tileW", "tileH", "alpha"].map(|k| ("bank", Ok(number(&b[k])))));
            }
            f.extend(["top", "solidFrom", "solidTo", "bottom"].map(|k| ("band", Ok(number(&draw["mask"][k])))));
        }
        _ => {
            f.push(("width", Ok(number(&draw["width"]))));
            f.extend(css(draw["color"].as_str().unwrap())[..3].iter().map(|c| ("color", Ok(*c))));
            let mut flat = |name, v: &Value| {
                let mut stack = vec![v];
                let mut numbers = Vec::new();
                while let Some(v) = stack.pop() {
                    match v {
                        Value::Array(a) => stack.extend(a.iter().rev()),
                        Value::Number(n) => numbers.push(n.as_f64().unwrap()),
                        _ => {}
                    }
                }
                f.extend(numbers.into_iter().map(|n| (name, Ok(n))));
            };
            flat("point", &draw["points"]);
            flat("segment", &draw["segments"]);
        }
    }
    f
}

fn difference(a: &Fields, b: &Fields) -> Option<String> {
    if a.len() != b.len() {
        return Some(format!("{} fields for {}", a.len(), b.len()));
    }
    a.iter().zip(b).find_map(|((name, a), (other, b))| {
        let same = name == other
            && match (a, b) {
                (Ok(a), Ok(b)) => (a - b).abs() <= TOLERANCE,
                (Err(a), Err(b)) => a == b,
                _ => false,
            };
        (!same).then(|| format!("{name} {a:?} for {other} {b:?}"))
    })
}

#[test]
#[ignore = "needs the corpus rust/parity/rooms.sh records"]
fn every_recorded_frame_is_drawn_the_same() {
    let path = std::env::var("ROOMS_CORPUS").unwrap_or_else(|_| concat!(env!("CARGO_MANIFEST_DIR"), "/../target/rooms-corpus/frames.jsonl").into());
    let file = std::fs::File::open(&path).unwrap_or_else(|e| panic!("{path}: {e} (record it: rust/parity/rooms.sh)"));
    let mut rooms = RoomFrame::default();
    let (mut frames, mut draws, mut differ) = (0, 0, Vec::new());
    for line in std::io::BufReader::new(file).lines() {
        let frame: Value = serde_json::from_str(&line.unwrap()).unwrap();
        let input = input_of(&frame);
        let mut clock = FixedClock::at(number(&frame["t"]));
        clock.still = input.tier == Tier::Still;
        clock.since = frame["since"].as_object().unwrap().iter().map(|(k, v)| (k.clone(), number(v))).collect();
        let mine: Vec<Draw> = rooms.compose(&input, &mut clock).into_iter().filter(|d| d.alpha() > ALPHA_FLOOR).collect();
        let want = frame["draws"].as_array().unwrap();
        frames += 1;
        draws += want.len();
        let found = if mine.len() != want.len() {
            let ids: Vec<&str> = want.iter().map(|d| d["id"].as_str().unwrap()).collect();
            let at = mine.iter().zip(&ids).position(|(m, w)| m.id() != *w).unwrap_or(mine.len().min(ids.len()));
            Some(format!("{} draws for {}; first other at {at}: {:?} for {:?}", mine.len(), want.len(), mine.get(at).map(Draw::id), ids.get(at)))
        } else {
            mine.iter().zip(want).find_map(|(m, w)| difference(&ours(m), &theirs(w)).map(|d| format!("{}: {d}", m.id())))
        };
        if let Some(found) = found {
            differ.push(format!("{} depth {} {} t {}: {found}", frame["room"], frame["depth"], frame["tier"], frame["t"]));
        }
    }
    println!("room parity: {frames} frames, {draws} draws");
    assert!(frames > 0, "{path} is empty");
    assert!(differ.is_empty(), "{} of {frames} frames differ\n{}", differ.len(), differ[..differ.len().min(12)].join("\n"));
}
