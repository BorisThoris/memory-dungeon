//! What a screen reader is given: the screen as a list of words, buttons and cards (`shell/speak.rs` makes it), handed to
//! the system natively through AccessKit, and on the web through elements laid invisibly over the canvas.
//!
//! An item is known by its place in the list and by nothing else: no card's id or pair ever leaves the game.

use crate::shell::speak::Act;
use crate::shell::Key;
use md_ui::ui::Rect;
use winit::event::WindowEvent;
use winit::event_loop::ActiveEventLoop;
use winit::window::{Window, WindowAttributes};

/// How often the list is made again.
const EVERY_MS: f64 = 150.0;

#[derive(Clone, Debug, PartialEq)]
pub struct Item {
    pub label: String,
    /// In design units.
    pub rect: Rect,
    /// Something chosen or not: a language, a door, a tool in hand.
    pub on: Option<bool>,
    /// What pressing it does; plain words have none.
    pub act: Option<Act>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Screen {
    pub items: Vec<Item>,
    pub focus: Option<usize>,
    /// What to say aloud now; None leaves the last words standing.
    pub news: Option<String>,
    pub language: String,
    /// Device pixels per design unit.
    pub scale: f32,
}

/// What the reader's user did.
#[derive(Clone, Debug)]
pub enum Asked {
    Press(Act),
    Focus(Act),
    Key(Key),
}

/// The same, as the host tells it: items by their place in the list.
enum Raw {
    Press(usize),
    Focus(usize),
    #[cfg_attr(not(target_arch = "wasm32"), allow(dead_code))]
    Key(Key),
}

pub struct Access {
    host: imp::Host,
    shown: Screen,
    next: f64,
}

/// The window must be made hidden: AccessKit takes hold of it before it is first shown (`Access::new` shows it).
pub fn window_attributes(attrs: WindowAttributes) -> WindowAttributes {
    if cfg!(target_arch = "wasm32") { attrs } else { attrs.with_visible(false) }
}

impl Access {
    pub fn new(event_loop: &ActiveEventLoop, window: &Window) -> Self {
        let host = imp::Host::new(event_loop, window);
        #[cfg(not(target_arch = "wasm32"))]
        window.set_visible(true);
        Access { host, shown: Screen::default(), next: 0.0 }
    }

    pub fn window_event(&mut self, window: &Window, event: &WindowEvent) {
        self.host.window_event(window, event);
    }

    /// Whether to make the list this frame.
    pub fn due(&mut self, now: f64) -> bool {
        let due = self.host.listening() && now >= self.next;
        if due {
            self.next = now + EVERY_MS;
        }
        due
    }

    pub fn show(&mut self, mut screen: Screen) {
        if screen.news.is_none() {
            screen.news = self.shown.news.clone();
        }
        if self.host.fresh() || screen != self.shown {
            self.host.show(&screen);
            self.shown = screen;
        }
    }

    pub fn asked(&mut self) -> Vec<Asked> {
        let act = |at: usize| self.shown.items.get(at)?.act.clone();
        let asked: Vec<Asked> = self
            .host
            .asked()
            .into_iter()
            .filter_map(|raw| match raw {
                Raw::Press(at) => act(at).map(Asked::Press),
                Raw::Focus(at) => act(at).map(Asked::Focus),
                Raw::Key(key) => Some(Asked::Key(key)),
            })
            .collect();
        if !asked.is_empty() {
            self.next = 0.0;
        }
        asked
    }
}

/// On the web the canvas loses the keyboard to an element of ours, not to another window.
pub fn focus_stayed_here() -> bool {
    imp::focus_stayed_here()
}

#[cfg(not(target_arch = "wasm32"))]
mod imp {
    use super::*;
    use accesskit::{Action, ActionHandler, ActionRequest, ActivationHandler, DeactivationHandler, Live, Node, NodeId, Role, Toggled, Tree, TreeId, TreeUpdate};
    use std::sync::atomic::{AtomicBool, Ordering::SeqCst};
    use std::sync::{Arc, Mutex};

    const ROOT: NodeId = NodeId(0);
    const NEWS: NodeId = NodeId(1);
    const ITEMS: u64 = 2;

    /// Shared with the handlers, which the system calls from threads of its own.
    #[derive(Clone, Default)]
    struct Wire {
        listening: Arc<AtomicBool>,
        fresh: Arc<AtomicBool>,
        asked: Arc<Mutex<Vec<ActionRequest>>>,
    }

    impl ActivationHandler for Wire {
        fn request_initial_tree(&mut self) -> Option<TreeUpdate> {
            self.fresh.store(true, SeqCst);
            self.listening.store(true, SeqCst);
            // The next frame sends it.
            None
        }
    }
    impl ActionHandler for Wire {
        fn do_action(&mut self, request: ActionRequest) {
            if let Ok(mut asked) = self.asked.lock() {
                asked.push(request);
            }
        }
    }
    impl DeactivationHandler for Wire {
        fn deactivate_accessibility(&mut self) {
            self.listening.store(false, SeqCst);
        }
    }

    pub struct Host {
        adapter: accesskit_winit::Adapter,
        wire: Wire,
    }

    pub fn tree(screen: &Screen) -> TreeUpdate {
        let mut root = Node::new(Role::Window);
        root.set_label("Memory Dungeon");
        root.set_language(screen.language.clone());
        root.set_children((0..screen.items.len() as u64 + 1).map(|i| NodeId(NEWS.0 + i)).collect::<Vec<_>>());
        let mut news = Node::new(Role::Label);
        news.set_live(Live::Polite);
        news.set_value(screen.news.clone().unwrap_or_default());
        let mut nodes = vec![(ROOT, root), (NEWS, news)];
        for (i, item) in screen.items.iter().enumerate() {
            let mut node = Node::new(if item.act.is_some() { Role::Button } else { Role::Label });
            if item.act.is_some() {
                node.set_label(item.label.clone());
                node.add_action(Action::Click);
                node.add_action(Action::Focus);
            } else {
                node.set_value(item.label.clone());
            }
            if let Some(on) = item.on {
                node.set_toggled(if on { Toggled::True } else { Toggled::False });
            }
            let [x0, y0, x1, y1] = [item.rect.x, item.rect.y, item.rect.right(), item.rect.bottom()].map(|v| f64::from(v * screen.scale));
            node.set_bounds(accesskit::Rect { x0, y0, x1, y1 });
            nodes.push((NodeId(ITEMS + i as u64), node));
        }
        TreeUpdate { nodes, tree: Some(Tree::new(ROOT)), tree_id: TreeId::ROOT, focus: screen.focus.map_or(ROOT, |i| NodeId(ITEMS + i as u64)) }
    }

    impl Host {
        pub fn new(event_loop: &ActiveEventLoop, window: &Window) -> Self {
            let wire = Wire::default();
            let adapter = accesskit_winit::Adapter::with_direct_handlers(event_loop, window, wire.clone(), wire.clone(), wire.clone());
            Host { adapter, wire }
        }
        pub fn window_event(&mut self, window: &Window, event: &WindowEvent) {
            self.adapter.process_event(window, event);
        }
        pub fn listening(&self) -> bool {
            self.wire.listening.load(SeqCst)
        }
        /// A reader has just begun to listen: it is sent the screen even if nothing on it changed.
        pub fn fresh(&self) -> bool {
            self.wire.fresh.swap(false, SeqCst)
        }
        pub fn show(&mut self, screen: &Screen) {
            self.adapter.update_if_active(|| tree(screen));
        }
        pub fn asked(&mut self) -> Vec<Raw> {
            let asked = self.wire.asked.lock().map(|mut asked| std::mem::take(&mut *asked)).unwrap_or_default();
            let raw = |request: ActionRequest| {
                let at = request.target_node.0.checked_sub(ITEMS)? as usize;
                match request.action {
                    Action::Click => Some(Raw::Press(at)),
                    Action::Focus => Some(Raw::Focus(at)),
                    _ => None,
                }
            };
            asked.into_iter().filter_map(raw).collect()
        }
    }

    pub fn focus_stayed_here() -> bool {
        false
    }
}

#[cfg(target_arch = "wasm32")]
mod imp {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;
    use wasm_bindgen::prelude::*;
    use web_sys::{Document, Event, HtmlCanvasElement, HtmlElement, KeyboardEvent};

    /// The elements stand where the canvas draws what they name, so a finger exploring the screen finds them there; the
    /// pointer goes through them to the canvas.
    pub struct Host(Option<Page>);

    struct Page {
        document: Document,
        canvas: HtmlCanvasElement,
        root: HtmlElement,
        news: HtmlElement,
        items: Vec<(HtmlElement, Item)>,
        asked: Rc<RefCell<Vec<Raw>>>,
        _listeners: [Closure<dyn FnMut(Event)>; 3],
    }

    fn style(element: &HtmlElement, of: &[(&str, &str)]) {
        for (name, value) in of {
            let _ = element.style().set_property(name, value);
        }
    }

    impl Page {
        fn new() -> Result<Page, JsValue> {
            let document = web_sys::window().and_then(|w| w.document()).ok_or("no document")?;
            let canvas = document.get_element_by_id("md-canvas").ok_or("no canvas")?.dyn_into::<HtmlCanvasElement>()?;
            canvas.set_attribute("aria-label", "Memory Dungeon")?;
            let element = |tag: &str| -> Result<HtmlElement, JsValue> { Ok(document.create_element(tag)?.dyn_into::<HtmlElement>()?) };
            let root = element("div")?;
            root.set_id("md-access");
            style(&root, &[("position", "fixed"), ("inset", "0"), ("overflow", "hidden"), ("opacity", "0"), ("pointer-events", "none")]);
            let news = element("div")?;
            news.set_attribute("aria-live", "polite")?;
            root.append_child(&news)?;
            document.body().ok_or("no body")?.append_child(&root)?;

            let asked: Rc<RefCell<Vec<Raw>>> = Default::default();
            let place = |event: &Event| event.target()?.dyn_into::<HtmlElement>().ok()?.get_attribute("data-item")?.parse::<usize>().ok();
            let to = asked.clone();
            let click = Closure::<dyn FnMut(Event)>::new(move |event: Event| to.borrow_mut().extend(place(&event).map(Raw::Press)));
            let to = asked.clone();
            let focus = Closure::<dyn FnMut(Event)>::new(move |event: Event| to.borrow_mut().extend(place(&event).map(Raw::Focus)));
            let to = asked.clone();
            // Enter and Space press the button by themselves; the canvas would have heard these.
            let key = Closure::<dyn FnMut(Event)>::new(move |event: Event| {
                let key = match event.unchecked_ref::<KeyboardEvent>().key().as_str() {
                    "ArrowLeft" => Key::Move(-1.0, 0.0),
                    "ArrowRight" => Key::Move(1.0, 0.0),
                    "ArrowUp" => Key::Move(0.0, -1.0),
                    "ArrowDown" => Key::Move(0.0, 1.0),
                    "Escape" => Key::Escape,
                    _ => return,
                };
                event.prevent_default();
                to.borrow_mut().push(Raw::Key(key));
            });
            for (name, listener) in [("click", &click), ("focusin", &focus), ("keydown", &key)] {
                root.add_event_listener_with_callback(name, listener.as_ref().unchecked_ref())?;
            }
            Ok(Page { document, canvas, root, news, items: Vec::new(), asked, _listeners: [click, focus, key] })
        }

        fn show(&mut self, screen: &Screen) -> Result<(), JsValue> {
            // CSS pixels per design unit: 1 unless a launch option scales the game.
            let css = screen.scale * self.canvas.client_width() as f32 / self.canvas.width().max(1) as f32;
            let held = self.document.active_element().is_some_and(|e| self.root.contains(Some(&e)));
            self.root.set_attribute("lang", &screen.language)?;
            let news = screen.news.as_deref().unwrap_or_default();
            if self.news.text_content().as_deref() != Some(news) {
                self.news.set_text_content(Some(news));
            }
            while self.items.len() > screen.items.len() {
                if let Some((element, _)) = self.items.pop() {
                    element.remove();
                }
            }
            for (i, item) in screen.items.iter().enumerate() {
                let old = self.items.get(i).map(|(_, old)| old);
                if old == Some(item) {
                    continue;
                }
                let button = item.act.is_some();
                let element = match self.items.get(i) {
                    Some((element, old)) if old.act.is_some() == button => element.clone(),
                    other => {
                        let new = self.document.create_element(if button { "button" } else { "p" })?.dyn_into::<HtmlElement>()?;
                        style(&new, &[("position", "absolute"), ("margin", "0"), ("overflow", "hidden"), ("white-space", "nowrap")]);
                        if button {
                            new.set_attribute("type", "button")?;
                            new.set_attribute("data-item", &i.to_string())?;
                        }
                        match other {
                            Some((element, _)) => element.replace_with_with_node_1(&new)?,
                            None => drop(self.root.append_child(&new)?),
                        }
                        new
                    }
                };
                if element.text_content().as_deref() != Some(&item.label) {
                    element.set_text_content(Some(&item.label));
                }
                match item.on {
                    Some(on) => element.set_attribute("aria-pressed", if on { "true" } else { "false" })?,
                    None => element.remove_attribute("aria-pressed")?,
                }
                let px = |v: f32| format!("{:.0}px", v * css);
                style(&element, &[("left", &px(item.rect.x)), ("top", &px(item.rect.y)), ("width", &px(item.rect.w)), ("height", &px(item.rect.h))]);
                let entry = (element, item.clone());
                if i < self.items.len() { self.items[i] = entry } else { self.items.push(entry) }
            }
            // The keyboard follows the game's focus, but only once a reader has brought it here.
            if let Some((element, _)) = screen.focus.filter(|_| held).and_then(|i| self.items.get(i)) {
                if self.document.active_element().as_ref() != Some(element.as_ref()) {
                    element.focus()?;
                }
            }
            Ok(())
        }
    }

    impl Host {
        pub fn new(_: &ActiveEventLoop, _: &Window) -> Self {
            Host(Page::new().map_err(|e| crate::platform::log(&format!("no accessibility mirror: {e:?}"))).ok())
        }
        pub fn window_event(&mut self, _: &Window, _: &WindowEvent) {}
        /// A page cannot tell whether a reader is there, so the elements always are.
        pub fn listening(&self) -> bool {
            self.0.is_some()
        }
        pub fn fresh(&self) -> bool {
            false
        }
        pub fn show(&mut self, screen: &Screen) {
            if let Some(Err(e)) = self.0.as_mut().map(|page| page.show(screen)) {
                crate::platform::log(&format!("accessibility mirror: {e:?}"));
            }
        }
        pub fn asked(&mut self) -> Vec<Raw> {
            self.0.as_ref().map(|page| std::mem::take(&mut *page.asked.borrow_mut())).unwrap_or_default()
        }
    }

    pub fn focus_stayed_here() -> bool {
        web_sys::window().and_then(|w| w.document()).is_some_and(|d| d.has_focus().unwrap_or(false))
    }
}

#[cfg(all(test, not(target_arch = "wasm32")))]
mod tests {
    use super::*;

    #[test]
    fn the_system_gets_every_item_where_it_is_drawn() {
        let item = |label: &str, act| Item { label: label.into(), rect: Rect::new(10.0, 20.0, 30.0, 40.0), on: None, act };
        let screen = Screen { items: vec![item("Paused", None), item("Resume", Some(Act::Start))], focus: Some(1), scale: 2.0, ..Default::default() };
        let tree = imp::tree(&screen);
        assert_eq!(tree.nodes.len(), 4);
        let (id, resume) = &tree.nodes[3];
        assert_eq!((*id, resume.label(), resume.role()), (tree.focus, Some("Resume"), accesskit::Role::Button));
        assert_eq!(resume.bounds(), Some(accesskit::Rect { x0: 20.0, y0: 40.0, x1: 80.0, y1: 120.0 }));
        assert_eq!(tree.nodes[2].1.value(), Some("Paused"));
    }
}
