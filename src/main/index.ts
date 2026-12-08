import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, screen, shell, dialog, net, protocol } from 'electron';
import { APP_ENTRY_URL, APP_SCHEME, APP_SCHEME_PRIVILEGES, resolveAppRequestPath } from './app-protocol';
import type { DisplayMode } from '../shared/contracts';
import { resolveDevServerUrl } from './dev-server-url';
import { handleFatalStartupFailure, runMainProcessAction } from './fatal-startup';
import { registerIpcHandlers } from './ipc';
import { PersistenceService } from './persistence';
import { loadRendererEntry } from './renderer-loader';
import {
    RENDERER_SECURITY_WEB_PREFERENCES,
    rendererNavigationIsAllowed
} from './renderer-security-policy';
import { mainBuildFlavour, mainSteamAppId } from './build-identity';
import { createSteamAdapter, prepareSteamBeforeReady } from './steam';
import { resolveStartupDisplayMode } from './startup-display-mode';
import {
    crashLogDirectoryFor,
    createCrashReporter,
    registerCrashHooks,
    type CrashHookTarget,
    type CrashReporter
} from './crash-reporter';
import {
    captureWindowState,
    DEFAULT_WINDOW_HEIGHT,
    DEFAULT_WINDOW_WIDTH,
    MIN_WINDOW_HEIGHT,
    MIN_WINDOW_WIDTH,
    resolveRestoredBounds,
    resolveStartupWindow
} from './window-bounds';

/** Single BrowserWindow; getter supports IPC after macOS close + activate without re-registering handlers. */
let mainWindow: BrowserWindow | null = null;
let persistence: PersistenceService | null = null;
let steamAdapter: ReturnType<typeof createSteamAdapter> | null = null;
let ipcHandlersRegistered = false;
let crashReporter: CrashReporter | null = null;

/**
 * Where to open. `resolveRestoredBounds` decides whether the stored placement still lands on a
 * display that exists, so a monitor unplugged since last launch opens centred at the default size
 * rather than off-screen.
 */
const resolveStartupBounds = (): { bounds: ReturnType<typeof resolveRestoredBounds>; maximized: boolean } => {
    if (!persistence) {
        return { bounds: null, maximized: false };
    }
    try {
        const stored = persistence.getWindowState();
        const displays = screen.getAllDisplays().map((display) => display.workArea);
        return { bounds: resolveRestoredBounds(stored.bounds, displays), maximized: stored.maximized };
    } catch (error) {
        console.error('[startup] window state read failed', error);
        return { bounds: null, maximized: false };
    }
};

/** The primary display's full bounds, or null when Electron cannot say (it then opens at the default size). */
const primaryDisplayBounds = (): ReturnType<typeof screen.getPrimaryDisplay>['bounds'] | null => {
    try {
        return screen.getPrimaryDisplay().bounds;
    } catch (error) {
        console.error('[startup] primary display read failed', error);
        return null;
    }
};

const createMainWindow = (displayMode: DisplayMode, onSteamDeck: boolean): BrowserWindow => {
    const restored = resolveStartupBounds();
    // SR-C1: a Steam Deck starts fullscreen at the display's size, whatever placement was stored.
    const startup = resolveStartupWindow({
        displayMode,
        onSteamDeck,
        primaryDisplay: onSteamDeck ? primaryDisplayBounds() : null,
        restoredBounds: restored.bounds,
        restoredMaximized: restored.maximized
    });
    const window = new BrowserWindow({
        width: startup.bounds?.width ?? DEFAULT_WINDOW_WIDTH,
        height: startup.bounds?.height ?? DEFAULT_WINDOW_HEIGHT,
        ...(startup.bounds ? { x: startup.bounds.x, y: startup.bounds.y } : {}),
        // The floor is a comfort limit, not a layout one: every screen is held to fitting far
        // smaller than this by the fit contract, so the window stays resizable on a 1366x768
        // laptop. The Deck's 1280x800 is above it too, should a player leave fullscreen there.
        minWidth: MIN_WINDOW_WIDTH,
        minHeight: MIN_WINDOW_HEIGHT,
        show: false,
        fullscreen: startup.fullscreen,
        backgroundColor: '#090d18',
        autoHideMenuBar: true,
        title: 'Memory Dungeon',
        webPreferences: {
            preload: path.join(__dirname, '../preload/index.js'),
            ...RENDERER_SECURITY_WEB_PREFERENCES
        }
    });

    window.once('ready-to-show', () => {
        if (startup.maximized) {
            window.maximize();
        }
        window.show();
    });

    /*
     * Remember the placement as it changes, not only on close: a crash or a forced quit should
     * still leave the window where the player put it. The writes are debounced because a drag
     * fires these continuously.
     */
    let rememberTimer: NodeJS.Timeout | null = null;
    const rememberPlacement = (): void => {
        if (rememberTimer) {
            clearTimeout(rememberTimer);
        }
        rememberTimer = setTimeout(() => {
            rememberTimer = null;
            if (!window.isDestroyed()) {
                persistence?.saveWindowState(captureWindowState(window));
            }
        }, 400);
    };
    window.on('resize', rememberPlacement);
    window.on('move', rememberPlacement);
    window.on('maximize', rememberPlacement);
    window.on('unmaximize', rememberPlacement);
    window.on('close', () => {
        if (rememberTimer) {
            clearTimeout(rememberTimer);
            rememberTimer = null;
        }
        persistence?.saveWindowState(captureWindowState(window));
    });

    const devServerUrl = resolveDevServerUrl(process.env.VITE_DEV_SERVER_URL, app.isPackaged);
    let rendererEntryUrl = devServerUrl ?? APP_ENTRY_URL;

    window.webContents.on('will-navigate', (event, targetUrl) => {
        if (!rendererNavigationIsAllowed(targetUrl, rendererEntryUrl)) {
            event.preventDefault();
        }
    });
    window.webContents.setWindowOpenHandler(({ url }) => {
        // The outbound links: the run-end wishlist link and the privacy policy (Settings > About).
        // Everything else stays denied.
        if (url.startsWith('https://store.steampowered.com/') || url === 'https://memory-dungeon-git.pages.dev/privacy' || url.startsWith('mailto:modaxxx009@yahoo.com?')) {
            void shell.openExternal(url);
        }
        return { action: 'deny' };
    });

    if (devServerUrl) {
        window.webContents.openDevTools({ mode: 'detach' });
    }
    void loadRendererEntry({
        developmentUrl: devServerUrl,
        loadDevelopmentUrl: (url) => window.loadURL(url),
        loadBundledFile: () => {
            rendererEntryUrl = APP_ENTRY_URL;
            return window.loadURL(APP_ENTRY_URL);
        },
        reportError: (source, error) => console.error(`[startup] ${source} renderer load failed`, error)
    }).then((source) => {
        if (source === 'failed' && !window.isDestroyed()) {
            dialog.showErrorBox(
                'Memory Dungeon could not start',
                'The renderer failed to load. Reinstall or rebuild the app, then try again.'
            );
            window.show();
        }
    });

    window.on('closed', () => {
        if (mainWindow === window) {
            mainWindow = null;
        }
    });

    return window;
};

const ensureServicesAndIpc = (): void => {
    if (!crashReporter) {
        /*
         * Before anything else that can fail. A crash during service startup is exactly the one a
         * player cannot describe, because the window never appears.
         */
        crashReporter = createCrashReporter({
            appVersion: app.getVersion(),
            directory: crashLogDirectoryFor(app)
        });
        /*
         * Electron types `App.on` as a union of per-event overloads and Node types `process.on`
         * the same way, so neither unifies with the plain `(event: string, ...)` seam the hook
         * registration is written against. The cast is at this one call site so the seam stays
         * something a test can hand a fake to.
         */
        registerCrashHooks(crashReporter, {
            app: app as unknown as CrashHookTarget,
            process: process as unknown as CrashHookTarget
        });
        if (crashReporter.priorCrashes.count > 0) {
            console.warn(
                `[crash] ${crashReporter.priorCrashes.count} crash report(s) from earlier sessions in ${crashReporter.directory}`
            );
        }
    }
    if (!persistence) {
        persistence = new PersistenceService();
    }
    if (!steamAdapter) {
        // Both baked in at build time (build-identity.ts): a demo started from Steam has no env to read.
        steamAdapter = createSteamAdapter({
            achievementsEnabled: mainBuildFlavour() !== 'demo',
            ...(steamBuildAppId !== undefined ? { appId: steamBuildAppId } : {})
        });
    }
    if (!ipcHandlersRegistered && persistence && steamAdapter) {
        registerIpcHandlers(() => mainWindow, persistence, steamAdapter, crashReporter);
        ipcHandlersRegistered = true;
    }
};

const createOrShowMainWindow = (): void => {
    ensureServicesAndIpc();

    if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) {
            mainWindow.restore();
        }
        mainWindow.focus();
        return;
    }

    const displayMode = persistence ? resolveStartupDisplayMode(persistence) : 'windowed';
    mainWindow = createMainWindow(displayMode, steamAdapter?.isRunningOnSteamDeck() ?? false);
};

// Before `ready`: Electron only grants a scheme its privileges (a real origin, fetch, streaming) here.
protocol.registerSchemesAsPrivileged([{ scheme: APP_SCHEME, privileges: APP_SCHEME_PRIVILEGES }]);

/** Serve `dist/` at `app://game/` (see app-protocol.ts for why not `file://`). */
const registerAppProtocol = (): void => {
    const distDir = path.join(app.getAppPath(), 'dist');
    protocol.handle(APP_SCHEME, (request) => {
        const filePath = resolveAppRequestPath(distDir, request.url);
        if (!filePath) {
            return new Response('Not found', { status: 404 });
        }
        return net.fetch(pathToFileURL(filePath).href);
    });
};

/*
 * Steam builds only, before the instance lock and `whenReady`: relaunch through Steam when the exe
 * was started outside it (SR-A3), and append the overlay's GPU switches while they can still take
 * effect (SR-A2). A relaunching copy leaves at once so the copy Steam starts can take the lock.
 */
const steamBuildAppId = app.isPackaged ? mainSteamAppId() : undefined;
const steamRelaunching =
    prepareSteamBeforeReady({
        appId: steamBuildAppId,
        isPackaged: app.isPackaged,
        appendSwitch: (name) => app.commandLine.appendSwitch(name)
    }) === 'relaunching_through_steam';
if (steamRelaunching) {
    app.exit(0);
}

const gotLock = !steamRelaunching && app.requestSingleInstanceLock();
const handleFatalStartup = (error: unknown): void => {
    handleFatalStartupFailure(error, {
        reportError: (failure) => {
            console.error('[startup] fatal main-process failure', failure);
            // The console is nobody's log on a packaged build; leave the record on disk too.
            crashReporter?.record('startup_fatal', failure);
        },
        showError: (title, message) => dialog.showErrorBox(title, message),
        quit: () => app.quit()
    });
};

if (steamRelaunching) {
    // Leaving: app.exit above ends the process without registering anything.
} else if (!gotLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        runMainProcessAction(createOrShowMainWindow, handleFatalStartup);
    });

    void app.whenReady().then(() => {
        registerAppProtocol();
        const started = runMainProcessAction(createOrShowMainWindow, handleFatalStartup);
        if (!started) {
            return;
        }

        app.on('activate', () => {
            if (BrowserWindow.getAllWindows().length === 0) {
                runMainProcessAction(createOrShowMainWindow, handleFatalStartup);
            }
        });
    }).catch(handleFatalStartup);
}

app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
        app.quit();
    }
});
