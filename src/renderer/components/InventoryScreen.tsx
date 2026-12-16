import { COMPONENT_PROSE } from '../copy/componentProse';
import { plainText, renderEmphasis } from '../copy/emphasis';
import { tr } from '../../shared/i18n';
import { EVOLUTIONS } from '../../shared/relic-evolution-rules';
import { awakeningDefinition, fusionDefinition, isAwake, relicAwakens, relicScoreFactors, SNOWBALL_RELIC_IDS, snowballRelicTitle } from '../../shared/snowball-relic-rules';
import { isRecastRelic } from '../../shared/relic-decide-rules';
import { runBlueprints } from '../../shared/boss-reward-rules';
import { blueprintLine, EVOLUTION_LINES } from '../copy/relicEvolutionCopy';
import { EvolutionGlyph } from './EvolutionGlyph';
import { MeteorGlyph, MutatorGlyph } from '../ui/inkGlyphs';
import { useLayoutEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { MUTATOR_CATALOG } from '../../shared/game-catalog';
import { getUiStateCopy } from '../../shared/ui-state-copy';
import { playUiBackSfx, playUiClickSfx, resumeUiSfxContext, uiSfxGainFromSettings } from '../audio/uiSfx';
import { useEscapeLeaves } from '../hooks/useEscapeLeaves';
import { useViewportSize } from '../hooks/useViewportSize';
import { Eyebrow, MetaFrame, Panel, ScreenTitle, UiButton } from '../ui';
import { useAppStore } from '../store/useAppStore';
import inRunFramedPanel from '../ui/metaInRunFramedPanel.module.css';
import metaStyles from './MetaScreen.module.css';
import { getMetaSubscreenLayout } from './metaStackedShellLayout';
import { createInventoryQuantityMap, modeTitle } from './inventoryScreenModel';
import styles from './InventoryScreen.module.css';
import { campUpgradeIdsFor, CURIO_RELIC_IDS, DECIDING_RELICS, STREAK_RELICS, POOL_RELIC_DEFINITIONS, hasRelic, usesCampUpgrades, relicRank, relicDefinition, relicText, campUpgradeBenefit, heldRelicIds, RELIC_SLOTS, RELIC_SLOTS_FROM } from '../../shared/run-relic-rules';
import { RELIC_SLOT_COPY } from '../copy/relicSlotCopy';
import { rarityOfRank, rarityRanks } from '../../shared/rarity-rank-rules';
import { RELIC_RARITY_LABEL } from '../copy/storeSheet';
import { runGold } from '../../shared/run-store-rules';
import { canAimMeteor, meteorCharges } from '../../shared/meteor-rules';

/**
 * Inventory. Two sections that matter mid-run: mutators, charges and tokens. The
 * run snapshot is one header line. Build identity, contract flags and economy restated the
 * codex and were removed.
 */

interface InventoryScreenProps {
    /** When true, shell title is `h2` so `GameScreen`'s level `h1` stays the sole document `h1`. */
    stackedOnGameplay?: boolean;
}

const CHARGE_ROWS: readonly { id: string; label: string }[] = [
    { id:'meteor_charge',label:tr.s('Meteors') },
    { id: 'crucible_charge', label: tr.s('Crucibles') },
    { id: 'storm_glass_charge', label: tr.s('Storm Glasses') },
    { id: 'still_bell_charge', label: tr.s('Still Bells') },
    { id: 'shuffle_charge', label: tr.s('Full shuffle') },
    { id: 'region_shuffle_charge', label: tr.s('Row / swap') },
    { id: 'peek_charge', label: tr.s('Peek') },
    { id: 'undo_charge', label: tr.s('Undo this floor') }
];

/**
 * A phone, either way up, cannot show the three sections at once: sideways the body is 231px and
 * the two columns asked about 380 each, so the body scrolled and the fit contract failed it. There
 * the run's Inventory is tabs, one section to a page, charges first - the actions a player opens it
 * for mid-run. A window this short or narrow gets them; everything else keeps the two columns.
 * Narrow means wherever the stylesheet stacks the columns (860px): a tablet held upright stacked
 * them too and the Mutators fell under the body's edge (2026-11-03, the fit contract at 834x1112).
 *
 * A desktop window gets the same tabs when the build outgrows the two columns: four long relics, an
 * evolution and three mutators were 757px of left column in a 627px body at 1440x900 (2026-12-03),
 * and the body scrolled at every desktop size. The columns are laid out first and measured before
 * the frame is painted; if they would scroll, the tabs replace them. A new window size or a change
 * to what the build holds lays the columns out and measures again, so a light build keeps its
 * overview and a heavy one never scrolls.
 *
 * On a phone even one page can outgrow the body: sideways a page is about 180px, and a heavy build's
 * Upgrades are several times that at the 12px floor. Splitting it into more tabs would only hide
 * relics behind more taps, and a fusion or blueprint makes the list longer still, so that page
 * scrolls on purpose: the page alone, with a fade and a chevron while there is more below (2026-12-04).
 */
const INVENTORY_TABS_MAX_WIDTH = 860;
const INVENTORY_TABS_MAX_HEIGHT = 560;
type InventoryTab = 'charges' | 'upgrades' | 'mutators';
const INVENTORY_TAB_LABEL: Readonly<Record<InventoryTab, string>> = {
    charges: tr.s('Charges'),
    upgrades: tr.s('Upgrades'),
    mutators: tr.s('Mutators')
};

const InventoryScreen = ({ stackedOnGameplay = false }: InventoryScreenProps) => {
    const bodyScrollRef = useRef<HTMLDivElement | null>(null);
    const [tab, setTab] = useState<InventoryTab>('charges');
    const { height: viewportHeight, width: viewportWidth } = useViewportSize();
    const compactTabbed =
        (viewportWidth > 0 && viewportWidth <= INVENTORY_TABS_MAX_WIDTH) ||
        (viewportHeight > 0 && viewportHeight <= INVENTORY_TABS_MAX_HEIGHT);
    const { closeSubscreen, openModeSelect, run, settings } = useAppStore(
        useShallow((state) => ({
            closeSubscreen: state.closeSubscreen,
            openModeSelect: state.openModeSelect,
            run: state.run,
            settings: state.settings
        }))
    );
    // What the columns hold and the window they are laid out in: when this changes, measure again.
    const fitKey = run
        ? [
              viewportWidth,
              viewportHeight,
              settings.uiScale,
              run.runRulesVersion,
              (run.relics ?? []).join(),
              (run.evolutions ?? []).join(),
              (run.fusions ?? []).join(),
              (run.awakened ?? []).join(),
              runBlueprints(run).join(),
              run.activeMutators.join()
          ].join('|')
        : '';
    const [overflow, setOverflow] = useState<{ key: string; tabbed: boolean }>({ key: '', tabbed: false });
    const measuring = stackedOnGameplay && !compactTabbed && run !== null && overflow.key !== fitKey;
    const tabbed = stackedOnGameplay && (compactTabbed || (overflow.key === fitKey && overflow.tabbed));
    useLayoutEffect(() => {
        if (!measuring) return;
        const body = bodyScrollRef.current;
        setOverflow({ key: fitKey, tabbed: body !== null && body.scrollHeight > body.clientHeight + 1 });
    }, [fitKey, measuring]);

    /*
     * A tab's page taller than the body scrolls, on purpose (`.tabPanel`): sideways on a phone the page
     * is about 180px and a heavy build's Upgrades are several times that. Measured, not guessed from
     * the window: a fusion or a blueprint can push any phone's page past its edge. While there is more
     * below (or above), the page says so: its edge fades and a chevron sits under it; at the end both go.
     */
    const tabPanelRef = useRef<HTMLDivElement | null>(null);
    const [pageScroll, setPageScroll] = useState<{ scrolls: boolean; above: boolean; below: boolean }>({ scrolls: false, above: false, below: false });
    const measurePageScroll = (): void => {
        const panel = tabPanelRef.current;
        if (!panel) return;
        const scrolls = panel.scrollHeight > panel.clientHeight + 1;
        const above = scrolls && panel.scrollTop > 1;
        const below = scrolls && panel.scrollTop + panel.clientHeight < panel.scrollHeight - 1;
        setPageScroll((was) => (was.scrolls === scrolls && was.above === above && was.below === below ? was : { scrolls, above, below }));
    };
    useLayoutEffect(() => {
        if (!tabbed) return;
        const panel = tabPanelRef.current;
        if (panel) panel.scrollTop = 0;
        measurePageScroll();
        // Fonts settling or a chip's text wrapping anew changes the page's height without a new key.
        const observer = typeof ResizeObserver === 'undefined' || !panel ? null : new ResizeObserver(measurePageScroll);
        if (observer && panel) {
            observer.observe(panel);
            for (const child of Array.from(panel.children)) observer.observe(child);
        }
        return () => observer?.disconnect();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tabbed, tab, fitKey]);

    const { shellStageClass, panelClassName, titleLevel } = getMetaSubscreenLayout(stackedOnGameplay, {
        panel: inRunFramedPanel.inRunPanel,
        hero: inRunFramedPanel.inRunHeroPanel
    });
    const shellClassName = `${metaStyles.shell} ${shellStageClass} ${stackedOnGameplay ? styles.inRunShell : ''}`.trim();
    const uiGain = uiSfxGainFromSettings(settings.masterVolume, settings.sfxVolume);
    const handleBack = (): void => {
        resumeUiSfxContext();
        playUiBackSfx(uiGain);
        closeSubscreen();
    };

    useEscapeLeaves(handleBack);

    if (!run) {
        const emptyState = getUiStateCopy('inventory_no_run');
        return (
            <section aria-label={tr.s("Inventory")} className={shellClassName} role="region">
                <header className={metaStyles.header}>
                    <div className={metaStyles.headerText}>
                        <Eyebrow tone="menu">{tr.s("Expedition")}</Eyebrow>
                        <ScreenTitle as={titleLevel} role="display">
                            {tr.s("Inventory")}
                        </ScreenTitle>
                        <p className={metaStyles.subtitle}>{tr.s("No active expedition.")}</p>
                    </div>
                    <UiButton size="md" variant="secondary" onClick={handleBack} type="button">
                        {tr.s("Back")}
                    </UiButton>
                </header>
                <div ref={bodyScrollRef} className={metaStyles.body}>
                    <MetaFrame data-testid="inventory-meta-frame-empty">
                        <Panel className={panelClassName} padding="lg" variant="default">
                            {/* What lives here and the way to it: the bare action label was all that showed. */}
                            <div className={styles.emptyState}>
                                <p className={styles.empty}>{emptyState.body}</p>
                                <UiButton
                                    size="md"
                                    variant="primary"
                                    type="button"
                                    onClick={() => {
                                        resumeUiSfxContext();
                                        playUiClickSfx(uiGain);
                                        openModeSelect();
                                    }}
                                >
                                    {emptyState.actionLabel}
                                </UiButton>
                            </div>
                        </Panel>
                    </MetaFrame>
                </div>
            </section>
        );
    }

    const quantities = createInventoryQuantityMap(run);
    const floor = run.board?.level ?? run.stats.highestLevel;
    const snapshot = [
        tr`Floor ${floor}`,
        modeTitle(run.gameMode ?? 'classic'),
        tr`Score ${run.stats.totalScore.toLocaleString()}`
    ].join(' · ');

    const upgradesSection = usesCampUpgrades(run) ? (
        <Panel className={panelClassName} padding="lg" variant="default">
            <section aria-label={tr.s("Run upgrades")} className={styles.section}>
                <h2 className={styles.sectionTitle}>{tr.s("Run upgrades ·")} {runGold(run)} gold</h2>
                <p className={styles.upgradesNote}>{COMPONENT_PROSE.inventoryScreenGoldBuysAutomaticUpgrades}</p>
                {run.runRulesVersion >= RELIC_SLOTS_FROM ? (
                    <p className={styles.upgradesNote} data-testid="inventory-relic-slots">{RELIC_SLOT_COPY.slotsLine(heldRelicIds(run).length, RELIC_SLOTS)}</p>
                ) : null}
                {/* Rules 116 (`rarity-rank-rules.ts`): a ranked relic is the rarity it was found at; only the ones held are listed. */}
                <ul className={styles.chips}>{campUpgradeIdsFor(run).filter((id) => !rarityRanks(run) || relicRank(run, id) > 0).map(id => <li className={styles.chip} key={id}>
                    <strong>{rarityRanks(run) ? `${relicDefinition(id).title} · ${RELIC_RARITY_LABEL[rarityOfRank(relicRank(run, id))]}` : <>{relicDefinition(id).title} {tr.s("· Rank")} {relicRank(run, id)}/3</>}</strong>
                    <span>{campUpgradeBenefit(id, relicRank(run, id), run)}</span>
                </li>)}
                {(run.evolutions ?? []).map((id) => <li className={styles.chip} data-testid={`inventory-evolution-${id}`} key={id}>
                    <strong><EvolutionGlyph className={styles.chipGlyph} id={id} />{EVOLUTIONS.find((recipe) => recipe.id === id)?.title ?? id} {tr.s("· Evolved")}</strong>
                    <span>{EVOLUTION_LINES[id as keyof typeof EVOLUTION_LINES] ?? ''}</span>
                </li>)}
                {runBlueprints(run).filter((id) => !(run.evolutions ?? []).includes(id)).map((id) => <li className={styles.chip} data-testid={`inventory-blueprint-${id}`} key={`blueprint-${id}`}>
                    <strong><EvolutionGlyph className={styles.chipGlyph} id={id} />{tr.s("Blueprint:")} {EVOLUTIONS.find((recipe) => recipe.id === id)?.title ?? id}</strong>
                    <span>{blueprintLine(id, run)}</span>
                </li>)}
                {CURIO_RELIC_IDS.filter((id) => hasRelic(run, id)).map((id) => <li className={styles.chip} data-testid={`inventory-relic-${id}`} key={id}>
                    <strong>{relicDefinition(id).title}</strong>
                    <span>{relicDefinition(id).body}</span>
                </li>)}
                {/* The relics that grow (`snowball-relic-rules.ts`): what each multiplies every match by, now. */}
                {/* Rules 109 (`relic-decide-rules.ts`): the recast relics say what they do on the floor, and show no score factor. */}
                {SNOWBALL_RELIC_IDS.filter((id) => hasRelic(run, id)).map((id) => {
                    const factor = relicScoreFactors(run).find((entry) => entry.id === id)?.factor ?? 1;
                    const body = relicText(id, run).body;
                    return <li className={styles.chip} data-testid={`inventory-relic-${id}`} key={id}>
                        <strong>{snowballRelicTitle(run, id, relicDefinition(id).title)}{isAwake(run, id) ? tr.s(' · Awakened') : ''}{id === 'interest_coin' || isRecastRelic(run, id) ? '' : ` · ×${factor.toFixed(2)}`}</strong>
                        <span>{isAwake(run, id) ? awakeningDefinition(id).body : relicAwakens(run, id) ? `${body} ${awakeningDefinition(id).mark}` : body}</span>
                    </li>;
                })}
                {/* Relics that decide the run (rules 109), from rules 112 the Gambler's Purse, from rules 114 the relic pool. */}
                {[...DECIDING_RELICS, ...STREAK_RELICS, ...POOL_RELIC_DEFINITIONS].filter((relic) => hasRelic(run, relic.id)).map((relic) => <li className={styles.chip} data-testid={`inventory-relic-${relic.id}`} key={relic.id}>
                    <strong>{relic.title}</strong>
                    <span>{relicText(relic.id, run).body}</span>
                </li>)}
                {/* Fusions (rules 102): two relics that grow, made one power at the stop. */}
                {(run.fusions ?? []).map((id) => <li className={styles.chip} data-testid={`inventory-fusion-${id}`} key={`fusion-${id}`}>
                    <strong>{fusionDefinition(id).title} {tr.s("· Fused")}</strong>
                    <span>{fusionDefinition(id).body}</span>
                </li>)}</ul>
            </section>
        </Panel>
    ) : null;
    const mutatorsSection = (
        <MetaFrame data-testid="inventory-meta-frame-mutators">
            <Panel className={panelClassName} padding="lg" variant="default">
                <section aria-labelledby="inventory-mutators-title" className={styles.section}>
                    <h2 className={styles.sectionTitle} id="inventory-mutators-title">
                        {tr.s("Mutators")}
                    </h2>
                    {run.activeMutators.length > 0 ? (
                        <ul className={styles.chips}>
                            {run.activeMutators.map((id) => {
                                const def = MUTATOR_CATALOG[id];
                                return (
                                    <li className={styles.chip} key={id} title={def?.description ? plainText(def.description) : undefined}>
                                        <strong><MutatorGlyph className={styles.chipGlyph} id={id} live />{def?.title ?? id}</strong>
                                        {def?.description ? <span>{renderEmphasis(def.description)}</span> : null}
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <p className={styles.empty}>{getUiStateCopy('inventory_no_mutators').message}</p>
                    )}
                </section>
            </Panel>
        </MetaFrame>
    );
    const suppliesSection = (
        <Panel className={`${panelClassName} ${styles.supplies}`} padding="lg" variant="default">
            <section aria-labelledby="inventory-charges-title" className={styles.section} data-testid="inventory-charges-panel">
                <h2 className={styles.sectionTitle} id="inventory-charges-title">
                    {tr.s("Charges and tokens")}
                </h2>
                <div className={styles.meteorCallout}>
                    <span className={styles.meteorGlyph} aria-hidden="true"><MeteorGlyph /></span>
                    <div className={styles.meteorCopy}>
                        <strong>{tr.s("Meteor strike")}</strong>
                        <p>{COMPONENT_PROSE.inventoryScreenCollectShardsThenChoose}</p>
                    </div>
                    <UiButton type="button" variant="primary" disabled={!canAimMeteor({...run,status:run.status==='paused' ? run.timerState.pausedFromStatus ?? 'paused' : run.status})}
                        onClick={() => useAppStore.getState().armMeteor()}>{tr.s("Call meteor ·")} {meteorCharges(run)}</UiButton>
                </div>
                <dl className={styles.charges}>
                    {CHARGE_ROWS.map((row) => (
                        <div className={styles.chargeRow} key={row.id}>
                            <dt>{row.label}</dt>
                            <dd>{quantities.get(row.id) ?? 0}</dd>
                        </div>
                    ))}
                    <div className={styles.chargeRow}>
                        <dt>{tr.s("Score multiplier")}</dt>
                        <dd>{run.matchScoreMultiplier.toFixed(2)}&times;</dd>
                    </div>
                </dl>
            </section>
        </Panel>
    );
    const tabs: InventoryTab[] = upgradesSection ? ['charges', 'upgrades', 'mutators'] : ['charges', 'mutators'];
    const shownTab = tabs.includes(tab) ? tab : 'charges';

    return (
        <section aria-label={tr.s("Inventory")} className={shellClassName} role="region">
            <header className={metaStyles.header} data-testid="inventory-meta-frame-run">
                <div className={metaStyles.headerText}>
                    <Eyebrow tone="menu">{tr.s("Run snapshot")}</Eyebrow>
                    <ScreenTitle as={titleLevel} role="display">
                        {tr.s("Inventory")}
                    </ScreenTitle>
                    <p className={metaStyles.subtitle} data-testid="inventory-run-line">
                        {snapshot}
                    </p>
                </div>
                <UiButton size="md" variant="secondary" onClick={handleBack} type="button">
                    {tr.s("Back")}
                </UiButton>
            </header>

            {tabbed ? (
                <div ref={bodyScrollRef} className={`${metaStyles.body} ${styles.tabbed}`} data-testid="inventory-tabbed">
                    <div aria-label={tr.s("Inventory sections")} className={styles.tabs} role="tablist">
                        {tabs.map((id) => (
                            <button
                                aria-controls={`inventory-tab-panel-${id}`}
                                aria-selected={shownTab === id}
                                className={styles.tab}
                                data-selected={shownTab === id}
                                data-testid={`inventory-tab-${id}`}
                                id={`inventory-tab-${id}`}
                                key={id}
                                onClick={() => {
                                    resumeUiSfxContext();
                                    playUiClickSfx(uiGain);
                                    setTab(id);
                                }}
                                role="tab"
                                type="button"
                            >
                                {INVENTORY_TAB_LABEL[id]}
                            </button>
                        ))}
                    </div>
                    <div
                        ref={tabPanelRef}
                        aria-labelledby={`inventory-tab-${shownTab}`}
                        className={styles.tabPanel}
                        data-more-above={pageScroll.above}
                        data-more-below={pageScroll.below}
                        data-scrolls={pageScroll.scrolls}
                        data-testid="inventory-tab-panel"
                        id={`inventory-tab-panel-${shownTab}`}
                        key={shownTab}
                        onScroll={measurePageScroll}
                        role="tabpanel"
                        tabIndex={pageScroll.scrolls ? 0 : undefined}
                    >
                        {shownTab === 'charges' ? suppliesSection : shownTab === 'upgrades' ? upgradesSection : mutatorsSection}
                    </div>
                    {pageScroll.below ? <span aria-hidden="true" className={styles.moreBelow} data-testid="inventory-more-below" /> : null}
                </div>
            ) : (
                <div ref={bodyScrollRef} className={`${metaStyles.body} ${styles.columns}`}>
                    <div className={styles.main}>
                        {upgradesSection}
                        {mutatorsSection}
                    </div>

                    {suppliesSection}
                </div>
            )}
        </section>
    );
};

export default InventoryScreen;
