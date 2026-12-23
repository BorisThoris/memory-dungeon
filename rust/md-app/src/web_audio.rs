//! The browser's side of the sound: Web Audio plays what the mixer says, the browser decodes the files, and workers
//! make the day's music.
//!
//! kira's own web backend mixes on the main thread with two buffers of 43 ms, so a long frame is a gap in the music.
//! Here the music is a looping `AudioBufferSourceNode`, which the browser mixes on its audio thread. An effect's voice
//! is made by md-audio a little ahead of when it is heard ([`AHEAD`]), in pieces, so starting one is short work.

use std::collections::BTreeMap;
use std::rc::Rc;
use std::sync::mpsc::Sender;

use js_sys::{Float32Array, Uint8Array};
use kira::Frame;
use md_audio::assets::SoundFile;
use md_audio::cues::render::{Recording, VoiceStream};
use md_audio::decode::ogg_seconds;
use md_audio::mixer::{CUE_RATE, GAIN_GLIDE_MS};
use md_audio::player::Player;
use wasm_bindgen::prelude::*;
use wasm_bindgen::JsCast;
use wasm_bindgen_futures::JsFuture;
use web_sys::{AudioBuffer, AudioBufferOptions, AudioBufferSourceNode, AudioContext, AudioContextOptions, AudioContextState, GainNode, MessageEvent, OfflineAudioContext, Worker, WorkerOptions, WorkerType};

use crate::platform::{log, now_ms};
use crate::sound::{piece_key, Arrived, GamePlayer};

/// How far ahead of the clock a voice is made, in seconds: a frame may be this late before the voice breaks off.
const AHEAD: f64 = 0.25;
/// The piece made at a time, in samples (50 ms), and how many of them a voice gets a frame.
const PIECE: usize = 2400;
const PIECES_A_FRAME: usize = 2;
/// A voice starts this much after it is asked for, so its first piece is in time.
const LEAD: f64 = 0.01;
/// A context that has not started by this long after the press (ms) will not: what waits for it is dropped.
const START_WAIT_MS: f64 = 1000.0;

/// Music in the browser's memory. `seconds` leaves out the padding its decoder can add to the end.
#[derive(Clone)]
pub struct Clip {
    buffer: AudioBuffer,
    seconds: f64,
}

struct Loop {
    clip: Clip,
    gain: f64,
    playing: bool,
    /// Where in the clip it stands (s): when it last started, or now if it is paused.
    offset: f64,
    /// The nodes, and when they started.
    live: Option<(AudioBufferSourceNode, GainNode, f64)>,
}

struct Voice {
    stream: VoiceStream,
    gain: GainNode,
    /// When the next piece is due.
    next: f64,
}

#[derive(Default)]
struct WebPlayer {
    /// None until the first press: a browser starts no sound before one.
    context: Option<AudioContext>,
    unlocked_at: f64,
    running: bool,
    loops: BTreeMap<u64, Loop>,
    voices: BTreeMap<u64, Voice>,
}

pub fn player() -> Result<GamePlayer, String> {
    Ok(Box::new(WebPlayer::default()))
}

fn said(e: JsValue) -> String {
    format!("{e:?}")
}

/// Glides a gain from where it is to `to`.
fn glide(context: &AudioContext, node: &GainNode, to: f64, seconds: f64) {
    let (gain, now) = (node.gain(), context.current_time());
    let _ = gain.cancel_scheduled_values(now);
    let _ = gain.set_value_at_time(gain.value(), now);
    let _ = gain.linear_ramp_to_value_at_time(to as f32, now + seconds);
}

impl Loop {
    fn start(&mut self, context: &AudioContext) -> Result<(), JsValue> {
        let (source, gain) = (context.create_buffer_source()?, context.create_gain()?);
        source.set_buffer(Some(&self.clip.buffer));
        source.set_loop(true);
        source.set_loop_end(self.clip.seconds);
        gain.gain().set_value(self.gain as f32);
        source.connect_with_audio_node(&gain)?;
        gain.connect_with_audio_node(&context.destination())?;
        source.start_with_when_and_grain_offset(0.0, self.offset)?;
        self.live = Some((source, gain, context.current_time()));
        Ok(())
    }

    /// Fades the nodes out and remembers the place.
    fn stop(&mut self, context: &AudioContext) {
        if let Some((source, gain, since)) = self.live.take() {
            let now = context.current_time();
            self.offset = (self.offset + now - since) % self.clip.seconds;
            glide(context, &gain, 0.0, 0.01);
            #[allow(deprecated)]
            let _ = source.stop_with_when(now + 0.02);
        }
    }
}

impl Voice {
    /// Makes the next piece and hands it to the browser; false at the voice's end.
    fn make(&mut self, context: &AudioContext) -> Result<bool, JsValue> {
        let mut frames = [Frame::ZERO; PIECE];
        let count = self.stream.next(&mut frames);
        if count == 0 {
            return Ok(false);
        }
        // A frame came too late for the last piece's end: go on from now.
        self.next = self.next.max(context.current_time());
        let buffer = AudioBuffer::new(&AudioBufferOptions::new(count as u32, CUE_RATE as f32).tap(|o| o.set_number_of_channels(2)))?;
        let mut side = [0f32; PIECE];
        for channel in 0..2 {
            for (slot, frame) in side.iter_mut().zip(&frames[..count]) {
                *slot = if channel == 0 { frame.left } else { frame.right };
            }
            buffer.copy_to_channel(&side[..count], channel)?;
        }
        let source = context.create_buffer_source()?;
        source.set_buffer(Some(&buffer));
        source.connect_with_audio_node(&self.gain)?;
        source.start_with_when(self.next)?;
        self.next += count as f64 / f64::from(CUE_RATE);
        Ok(true)
    }
}

/// `value.tap(|v| ...)`: web-sys's option objects are set field by field.
trait Tap: Sized {
    fn tap(self, set: impl FnOnce(&Self)) -> Self {
        set(&self);
        self
    }
}
impl<T> Tap for T {}

impl Player for WebPlayer {
    type Clip = Clip;

    fn play_loop(&mut self, id: u64, clip: &Clip, gain: f64) -> Result<(), String> {
        let mut track = Loop { clip: clip.clone(), gain, playing: true, offset: 0.0, live: None };
        if let Some(context) = &self.context {
            track.start(context).map_err(said)?;
        }
        self.loops.insert(id, track);
        Ok(())
    }

    fn set_loop_gain(&mut self, id: u64, gain: f64) {
        let Some(track) = self.loops.get_mut(&id) else { return };
        track.gain = gain;
        if let (Some(context), Some((_, node, _))) = (&self.context, &track.live) {
            glide(context, node, gain, GAIN_GLIDE_MS as f64 / 1000.0);
        }
    }

    fn set_loop_playing(&mut self, id: u64, playing: bool) {
        let Some(track) = self.loops.get_mut(&id) else { return };
        track.playing = playing;
        match &self.context {
            Some(context) if playing && track.live.is_none() => {
                if let Err(e) = track.start(context) {
                    log(&format!("SOUND music: {e:?}"));
                }
            }
            Some(context) if !playing => track.stop(context),
            _ => {}
        }
    }

    fn stop_loop(&mut self, id: u64) {
        if let (Some(mut track), Some(context)) = (self.loops.remove(&id), &self.context) {
            track.stop(context);
        }
    }

    fn play_voice(&mut self, id: u64, stream: VoiceStream, wait: f64) -> Result<(), String> {
        let Some(context) = self.context.as_ref().filter(|_| self.running || now_ms() - self.unlocked_at < START_WAIT_MS) else { return Ok(()) };
        let gain = context.create_gain().map_err(said)?;
        gain.connect_with_audio_node(&context.destination()).map_err(said)?;
        // On a whole sample, so each piece starts exactly where the last ends.
        let rate = f64::from(CUE_RATE);
        let next = ((context.current_time() + LEAD + wait) * rate).ceil() / rate;
        let mut voice = Voice { stream, gain, next };
        voice.make(context).map_err(said)?;
        self.voices.insert(id, voice);
        Ok(())
    }

    fn stop_voice(&mut self, id: u64, seconds: f64) {
        if let (Some(voice), Some(context)) = (self.voices.remove(&id), &self.context) {
            glide(context, &voice.gain, 0.0, seconds);
        }
    }

    fn voices(&self) -> usize {
        self.voices.len()
    }

    fn tick(&mut self) {
        let Some(context) = &self.context else { return };
        let running = context.state() == AudioContextState::Running;
        if running != self.running {
            self.running = running;
            log(&format!("SOUND the browser's audio is {} at {:.0} ms", if running { "running" } else { "not running" }, now_ms()));
        }
        if !running && now_ms() - self.unlocked_at > START_WAIT_MS {
            self.voices.clear();
            return;
        }
        let now = context.current_time();
        self.voices.retain(|_, voice| {
            for _ in 0..PIECES_A_FRAME {
                if voice.next > now + AHEAD {
                    break;
                }
                match voice.make(context) {
                    Ok(true) => {}
                    Ok(false) => break,
                    Err(e) => {
                        log(&format!("SOUND effect: {e:?}"));
                        return false;
                    }
                }
            }
            voice.stream.left() > 0 || voice.next > now
        });
    }

    fn unlock(&mut self) {
        if let Some(context) = &self.context {
            if context.state() == AudioContextState::Suspended {
                self.unlocked_at = now_ms();
                let _ = context.resume();
            }
            return;
        }
        let options = AudioContextOptions::new();
        options.set_sample_rate(CUE_RATE as f32);
        let context = match AudioContext::new_with_context_options(&options).or_else(|_| AudioContext::new()) {
            Ok(context) => context,
            Err(e) => return log(&format!("SOUND off: {e:?}")),
        };
        self.unlocked_at = now_ms();
        let _ = context.resume();
        for track in self.loops.values_mut().filter(|track| track.playing) {
            if let Err(e) = track.start(&context) {
                log(&format!("SOUND music: {e:?}"));
            }
        }
        self.context = Some(context);
    }
}

/// Decodes the files with the browser's decoder, off the main thread. It works before the first press.
pub fn decode(files: Vec<(SoundFile, String, Vec<u8>)>, done: &Sender<Arrived>) {
    for (file, path, bytes) in files {
        let done = done.clone();
        wasm_bindgen_futures::spawn_local(async move {
            let arrived = match decode_one(&bytes).await {
                Err(e) => Arrived::Failed(format!("{path}: {e:?}")),
                Ok(clip) => match file {
                    SoundFile::Music(key) => Arrived::Loop(key, clip),
                    SoundFile::Cue(cue) => match recording(&clip) {
                        Ok(recording) => Arrived::Cue(cue, recording),
                        Err(e) => Arrived::Failed(format!("{path}: {e:?}")),
                    },
                },
            };
            let _ = done.send(arrived);
        });
    }
}

async fn decode_one(bytes: &[u8]) -> Result<Clip, JsValue> {
    let decoder = OfflineAudioContext::new_with_number_of_channels_and_length_and_sample_rate(2, 1, CUE_RATE as f32)?;
    let buffer = JsFuture::from(decoder.decode_audio_data(&Uint8Array::from(bytes).buffer())?).await?;
    let buffer: AudioBuffer = buffer.dyn_into()?;
    let seconds = ogg_seconds(bytes).unwrap_or(f64::INFINITY).min(buffer.duration());
    Ok(Clip { buffer, seconds })
}

/// A short recording copied out of the browser, for md-audio to make voices of.
fn recording(clip: &Clip) -> Result<Recording, JsValue> {
    let length = ((clip.seconds * f64::from(CUE_RATE)).round() as usize).min(clip.buffer.length() as usize);
    let left = clip.buffer.get_channel_data(0)?;
    let right = if clip.buffer.number_of_channels() > 1 { clip.buffer.get_channel_data(1)? } else { left.clone() };
    let frames: Vec<Frame> = left.iter().zip(&right).take(length).map(|(&left, &right)| Frame { left, right }).collect();
    Ok(Recording { frames: frames.into(), sample_rate: CUE_RATE })
}

/// The workers making the day's music; they stop when this is dropped.
pub struct Crew {
    workers: Vec<Worker>,
    _heard: Vec<Rc<Closure<dyn FnMut(JsValue)>>>,
}

impl Drop for Crew {
    fn drop(&mut self) {
        self.workers.iter().for_each(Worker::terminate);
    }
}

/// Has two workers (`web/day-worker.js`) make the pieces. Workers need no cross-origin isolation: each has the game's
/// wasm to itself, already compiled, and hands the samples over without copying.
pub fn compose(salt: &str, names: &[&str], done: &Sender<Arrived>) -> Crew {
    let mut crew = Crew { workers: Vec::new(), _heard: Vec::new() };
    for hand in 0..2 {
        let share: Vec<&str> = names.iter().copied().skip(hand).step_by(2).collect();
        match hire(salt, &share, done) {
            Ok((worker, heard)) => {
                crew.workers.push(worker);
                crew._heard.extend(heard);
            }
            Err(e) => share.iter().for_each(|_| drop(done.send(Arrived::NoPiece(format!("{e:?}"))))),
        }
    }
    crew
}

type Heard = [Rc<Closure<dyn FnMut(JsValue)>>; 2];

fn hire(salt: &str, share: &[&str], done: &Sender<Arrived>) -> Result<(Worker, Heard), JsValue> {
    let options = WorkerOptions::new();
    options.set_type(WorkerType::Module);
    let worker = Worker::new_with_options("day-worker.js", &options)?;
    let left = Rc::new(std::cell::Cell::new(share.len()));
    let message = {
        let (done, left) = (done.clone(), left.clone());
        Rc::new(Closure::<dyn FnMut(JsValue)>::new(move |event: JsValue| {
            left.set(left.get().saturating_sub(1));
            let data = event.unchecked_into::<MessageEvent>().data();
            let _ = done.send(piece(&data).unwrap_or_else(|e| Arrived::NoPiece(format!("{e:?}"))));
        }))
    };
    let error = {
        let done = done.clone();
        Rc::new(Closure::<dyn FnMut(JsValue)>::new(move |_: JsValue| {
            // The worker did not load, or stopped: nothing more comes from it.
            (0..left.replace(0)).for_each(|_| drop(done.send(Arrived::NoPiece("its worker failed".into()))));
        }))
    };
    worker.set_onmessage(Some((*message).as_ref().unchecked_ref()));
    worker.set_onerror(Some((*error).as_ref().unchecked_ref()));
    let job = js_sys::Object::new();
    let names: js_sys::Array = share.iter().map(|name| JsValue::from_str(name)).collect();
    for (key, value) in [("module", wasm_bindgen::module()), ("salt", salt.into()), ("names", names.into())] {
        js_sys::Reflect::set(&job, &key.into(), &value)?;
    }
    worker.post_message(&job)?;
    Ok((worker, [message, error]))
}

/// A worker's answer, `{ name, rate, samples }`: the left side's samples, then the right's.
fn piece(data: &JsValue) -> Result<Arrived, JsValue> {
    let get = |key: &str| js_sys::Reflect::get(data, &key.into());
    let name = get("name")?.as_string().ok_or("no name")?;
    let samples: Float32Array = get("samples")?.dyn_into().map_err(|_| "no samples")?;
    let rate = get("rate")?.as_f64().ok_or("no rate")?;
    let length = samples.length() / 2;
    let buffer = AudioBuffer::new(&AudioBufferOptions::new(length, rate as f32).tap(|o| o.set_number_of_channels(2)))?;
    for channel in 0..2 {
        let side = samples.subarray(channel * length, (channel + 1) * length);
        js_sys::Reflect::get(&buffer, &"copyToChannel".into())?.unchecked_into::<js_sys::Function>().call2(&buffer, &side, &channel.into())?;
    }
    let seconds = buffer.duration();
    Ok(Arrived::Piece(piece_key(&name), Clip { buffer, seconds }))
}

/// Makes one piece of the day's music, in a worker: its left side's samples, then its right side's.
#[wasm_bindgen]
pub fn render_day_piece(salt: &str, name: &str) -> Float32Array {
    let sound = md_audio::daily_render::daily_piece_sound(&md_audio::composer::compose_daily_piece(salt, name));
    let sides: Vec<f32> = sound.frames.iter().map(|f| f.left).chain(sound.frames.iter().map(|f| f.right)).collect();
    Float32Array::from(&sides[..])
}

/// The sample rate of [`render_day_piece`].
#[wasm_bindgen]
pub fn day_piece_rate() -> u32 {
    md_audio::daily_render::RATE
}
