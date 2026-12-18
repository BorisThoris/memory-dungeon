import type { CarveDirection, FusionId, RelicId, TileTraitKind } from '../../shared/contracts';
import type { BlueprintId } from '../../shared/boss-reward-rules';
import type { StoreItemId } from '../../shared/run-store-rules';
import type { CosmeticId } from '../../shared/cosmetic-ids';
import type { ClassicRunSetup } from '../../shared/classic-run-setup';
import type {
    AchievementId,
    RunState,
    SaveData,
    Settings,
    SubscreenReturnView,
    ViewState
} from '../../shared/contracts';
import type { MetaProgressionUnlockResult } from '../../shared/meta-progression';
import type { MatchScorePop, MismatchScorePop } from './matchScorePop';
import type { SuspendedRunSummary } from './suspendedRun';
import type { PlaytestStoreSlice } from './playtestStoreSlice';

export interface AppState extends PlaytestStoreSlice {
    hydrated: boolean;
    hydrating: boolean;
    steamConnected: boolean;
    view: ViewState;
    settingsReturnView: SubscreenReturnView;
    subscreenReturnView: SubscreenReturnView;
    saveData: SaveData;
    settings: Settings;
    run: RunState | null;
    runStartSaveData: SaveData | null;
    /** A run put down mid-way and waiting on the menu's Continue (`suspendedRun.ts`), or null. */
    suspendedRun: SuspendedRunSummary | null;
    /** Picks the put-down run back up, paused where it was left. */
    continueSuspendedRun: () => void;
    /** Goes to the menu with the run kept for Continue (the Retreat dialog's Save and leave). */
    leaveRunForLater: () => void;
    /** A fresh profile on this device, the settings kept (Settings > About > Reset). */
    deleteAllProgress: () => Promise<void>;
    /** Replaces the profile with one exported from another device (validated), the settings kept. */
    importSaveData: (incoming: unknown) => Promise<void>;
    newlyUnlockedAchievements: AchievementId[];
    /** Non-blocking copy when Steam achievement sync fails (local save still applied). */
    achievementBridgeNotice: string | null;
    clearAchievementBridgeNotice: () => void;
    /** Disk / localStorage save failures (autosave or settings write). */
    persistenceWriteNotice: string | null;
    clearPersistenceWriteNotice: () => void;
    /** Save read failures during boot/hydration; blocks autosave so corrupt storage is not overwritten by defaults. */
    /** Crash reports earlier sessions left behind, phrased for Settings. Null when there are none. */
    priorCrashNotice: string | null;
    saveReadFailureNotice: string | null;
    saveWritesBlockedByReadFailure: boolean;
    clearSaveReadFailureNotice: () => void;
    /**
     * Sets an unreadable save aside and starts a fresh profile, re-enabling writes. The only way
     * out of a read failure from inside the game.
     */
    recoverUnreadableSave: () => Promise<void>;
    boardPinMode: boolean;
    peekModeArmed: boolean;
    regionShuffleArmed: boolean;
    tileSwapArmed: boolean;
    tileSwapFirstTileId: string | null;
    /** Transient floating +score near matched tiles (Gameplay column). */
    matchScorePop: MatchScorePop | null;
    dismissMatchScorePop: () => void;
    /** Transient miss floater after mismatch resolve (same anchor as match floater). */
    mismatchScorePop: MismatchScorePop | null;
    dismissMismatchScorePop: () => void;
    hydrate: () => Promise<void>;
    /**
     * The main run. The setup carries what the retired preset cards used to start — a timer, a
     * joker, a vow, an unrecorded run, a calmer pace — as choices about this run.
     */
    startRun: (setup?: ClassicRunSetup) => void;
    /**
     * The Collection's ban list (`relic-ban-rules.ts`): ban a relic, or lift its ban. Refused (nothing changes) past the cap or
     * when a rarity would be left too thin to fill the shelf. Saved to the profile; the next run started takes it.
     */
    toggleRelicBan: (id: RelicId) => void;
    /** The Collection's pick (`cosmetics.ts` `equipCosmetic`): show an owned cosmetic in its slot, a card back on the board. A locked one changes nothing. */
    equipCosmetic: (id: CosmeticId) => void;
    /** Same-device multiplayer; defaults to two seats. */
    startPassAndPlayRun: (seats?: number) => void;
    /**
     * Opens the save file in the desktop file manager. Export, import and backup are all "copy the
     * file yourself" in this build, so finding the file is the whole task.
     */
    revealSaveFile: () => void;
    /** Starts the run a pasted share key describes; ignores anything that is not a key. */
    startSharedRun: (pastedText: string) => void;
    /**
     * Today's descent (`daily-seed.ts`): the UTC day's seed in the one mode. The day's first start is its
     * counted attempt and is spent in the save as it begins; a later start plays the same board and counts nothing.
     */
    startDailySeedRun: () => void;
    /**
     * The weekly trial (`daily-seed.ts`): the ISO week's seed with its fixed modifiers, the daily's rules with a week for a
     * day. The week's first start is its counted attempt; a later start plays the same run and counts nothing.
     */
    startWeeklyTrialRun: () => void;
    /** An authored challenge (`authored-challenges.ts`): its setup on a fresh seed; felling the Warden completes it. */
    startChallengeRun: (challengeId: string) => void;
    /**
     * Where the day's counted attempt landed on its Steam board, once Steam answers (`daily-seed.ts`); null
     * outside Steam, before the answer, or when the run did not post. Keyed by the day so a stale answer shows nowhere.
     */
    dailyBoardResult: { readonly dateKey: string; readonly rank: number; readonly entries: number } | null;
    dismissPowersFtue: () => Promise<void>;
    /** Puts the menu's note on the helps for a weaker memory away for this profile (`memoryHelpNote.ts`). */
    dismissMemoryHelpNote: () => Promise<void>;
    goToMenu: () => void;
    openModeSelect: () => void;
    openCollection: () => void;
    openProfile: () => void;
    openInventoryFromMenu: () => void;
    openCodexFromMenu: () => void;
    openInventoryFromPlaying: () => void;
    /** The store stop's purchase: buys one item into the live run, or does nothing the sheet would refuse. */
    buyStoreItem: (id: StoreItemId) => void;
    /** At the stop (rules 100): evolve two rank-3 relics by a boss's blueprint (`relic-evolution-rules.ts`). */
    evolveAtStop: (id: BlueprintId) => void;
    /** At the stop (rules 102): fuse two relics that grow into one power (`snowball-relic-rules.ts`). */
    fuseAtStop: (id: FusionId) => void;
    /** At the stop (rules 113, `stop-choice-rules.ts`): draw the shelf's relics again, for a price. */
    rerollAtStop: () => void;
    /** At the stop (rules 113): sell a held relic for half what was paid for it. */
    sellRelicAtStop: (id: RelicId) => void;
    /** At the stop (rules 113): set a shelf relic aside for the next stop, or take it back. */
    setAsideAtStop: (id: RelicId) => void;
    /** Walks through a travel door at a floor clear (`realm-rules.ts`) and builds the next floor there. */
    travelThroughRealmDoor: (index: number) => void;
    /** The Warden's clear (DGE-006): the same run goes on into Endless instead of ending as the win. */
    descendIntoEndless: () => void;
    /** Spends a bomb on the one card face up (`applyBomb`), or does nothing when it cannot. */
    useBomb: () => void;
    /** Spends a Sweep on a trait (`trait-charge-rules.ts`, rules 115): one face-down pair of it leaves the board. */
    useSweep: (trait: TileTraitKind) => void;
    /** Spends an Inscription: the card's pair, both of whose cards were turned this floor, carries the trait (rules 115). */
    useInscribe: (tileId: string, trait: TileTraitKind) => void;
    /** Melt the face-up card's pair and recast its element (`crucible-rules.ts`). */
    useCrucible: () => void;
    /** Break a storm glass: the realm's peak weather now (`storm-glass-rules.ts`). */
    useStormGlass: () => void;
    /** Ring a still bell: the realm lets go of its cards, then answers (`still-bell-rules.ts`). */
    useStillBell: () => void;
    /** Take up the Miser's Purse a Curio offered (`misers-purse-rules.ts`). */
    /** Takes up the Miser's Purse; with every relic slot held it names the relic it replaces (DGE-013). */
    takeMisersPurse: (replaceRelicId?: 'deep_pockets' | 'gilded_chain' | 'long_look' | 'tallow_candle') => void;
    armMeteor: () => void;
    useMeteor: (tileId: string) => void;
    /** Opens the Zone (`igniteZone`): the combo burns, time stops. Does nothing when it cannot open. */
    igniteZone: () => void;
    /** Cash in (`combo-cash-in-rules.ts`, `?combo2=1`): bank the combo's pot and end the combo. */
    cashInCombo: () => void;
    /** The Hold (`hold-rules.ts`): start holding, or release every held pair's break at once. */
    startHold: () => void;
    /** Carve (`carve-rules.ts`): aim the next pop. */
    carve: (direction: CarveDirection) => void;
    /** Reprise (`reprise-rules.ts`): pay the floor's last turns again. */
    reprise: () => void;
    releaseHold: () => void;
    /** Ends an open Zone early (`resolveZone`): everything face up plays at once. */
    resolveZone: () => void;
    openCodexFromPlaying: () => void;
    closeSubscreen: () => void;
    openSettings: (returnView?: SubscreenReturnView) => void;
    closeSettings: () => void;
    updateSettings: (settings: Settings) => Promise<void>;
    claimMetaProgressionReward: (rowId: string) => MetaProgressionUnlockResult;
    pressTile: (tileId: string) => void;
    togglePeekMode: () => void;
    toggleTileSwapArmed: () => void;
    undoResolvingFlip: () => void;
    /**
     * Go on from a miss: the two missed cards turn back now. The Go on button of a miss held for the
     * player (`isMissHeldForPlayer`), and the same as tapping a missed card.
     */
    goOnFromMiss: () => void;
    toggleRegionShuffleArmed: () => void;
    shuffleBoard: () => void;
    notifyMemorizeBoardReady: (boardKey: string) => void;
    /** Ends the study period early, on a deliberate double tap of the board. */
    skipMemorizePhase: () => void;
    applyFlashPairPower: () => void;
    /** Say hello to the floor's resident. Free, once per floor. */
    greetFloorResident: () => void;
    toggleBoardPinMode: () => void;
    pause: () => void;
    resume: () => void;
    reflowBoard: (columns: number) => void;
    autoMatchFinalPair: () => void;
    continueToNextLevel: () => void;
    restartRun: () => void;
    endRun: () => void;
    triggerDebugReveal: () => void;
}
