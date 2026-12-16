import { plural, tr } from '../../shared/i18n';
import { plainText, renderEmphasis } from '../copy/emphasis';
import { useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ACHIEVEMENT_BY_ID } from '../../shared/achievements';
import { FEATS, hasFeat } from '../../shared/feat-unlocks';
import { getCosmeticCollectionRows, isCardBackId, type CosmeticId } from '../../shared/cosmetics';
import { HONOR_UNLOCK_CATALOG, HONOR_UNLOCK_ORDER, hasHonorUnlock } from '../../shared/honorUnlocks';
import { getMetaHonorMarks, getPermanentUpgradeRows } from '../../shared/meta-progression';
import { ACHIEVEMENT_IDS } from '../../shared/save-data';
import { GAME_RULES_VERSION, type RelicId } from '../../shared/contracts';
import { bannableRelics, legalRelicBans, relicBanCap, relicBanRefusal } from '../../shared/relic-ban-rules';
import { relicText } from '../../shared/run-relic-rules';
import { getActiveContentLock } from '../../shared/content-lock-state';
import { DEMO_LOCK_COPY } from '../copy/fullGameLedgerCopy';
import { relicRarity } from '../../shared/stop-choice-rules';
import { playUiBackSfx, playUiClickSfx, resumeUiSfxContext, uiSfxGainFromSettings } from '../audio/uiSfx';
import { FittedGrid, MetaShell, SectionRail } from '../ui';
import { collectionStorageNote } from '../copy/collectionStorageNote';
import { hasDesktopBridge } from '../desktop-client';
import { useAppStore } from '../store/useAppStore';
import { achievementArtUrl, warmAchievementArt } from '../assets/ui/achievements/achievementArt';
import { relicArtUrl } from '../assets/ui/relics/relicArt';
import { cardBackPlateUrl } from './cardBackArt';
import styles from './CollectionScreen.module.css';

/**
 * Collection. One section rail over one fitted grid: achievements, feats, honors, cosmetics,
 * upgrades. Each card states what it is, whether it is earned, and what earns it. The reward
 * signal, gallery, payoff burst, lane-map and impact strips restated the same rows and are gone.
 *
 * Relics (`relic-ban-rules.ts`): every relic the shelf can offer, each a button that bans it from the stops' shelves or
 * lifts its ban. Replicat's ban list; the rules cap it (a third of the pool, ten at most) and keep each rarity able to fill a
 * shelf, and a refused press changes nothing and says why on the card.
 */

type CollectionSectionId = 'achievements' | 'feats' | 'honors' | 'cosmetics' | 'upgrades' | 'relics';

interface CollectionEntry {
    id: string;
    title: string;
    detail: string;
    /** Right-aligned state chip: Earned, Locked, 3 picks, Equipped. */
    status: string;
    earned: boolean;
    /** The Relics section: the relic the card bans, and whether a press would be refused. */
    relic?: { id: RelicId; banned: boolean; refused: boolean };
    /** The demo's Relics section (`content-lock.ts`): no toggle, and whether the demo holds the relic back. */
    demoRelic?: { id: RelicId; heldBack: boolean };
    /**
     * A small painting beside the title (batch C, 2026-12-16): an achievement's medallion (`achievementArt.ts`), greyed
     * while locked, or a relic's painting as an ink plate (`relicArt.ts`). None when the thing has no painting yet.
     */
    art?: { url: string; kind: 'medallion' | 'plate' | 'card'; dim: boolean };
    /** The Cosmetics section: an owned cosmetic the card puts in its slot when pressed, and whether it already is. */
    cosmetic?: { id: CosmeticId; equipped: boolean };
}

const relicPlate = (id: RelicId, dim: boolean): CollectionEntry['art'] => {
    const url = relicArtUrl(id);
    return url ? { url, kind: 'plate', dim } : undefined;
};

interface CollectionSection {
    id: CollectionSectionId;
    label: string;
    kicker: string;
    entries: readonly CollectionEntry[];
    /** "12 of 30" for the rail badge and the subtitle. */
    earnedCount: number;
    /** A rail badge and a subtitle of the section's own, in place of "12 of 30". */
    badge?: string;
    summary?: string;
}

const CollectionScreen = () => {
    const { closeSubscreen, equipCosmetic, saveData, settings, steamConnected, toggleRelicBan } = useAppStore(
        useShallow((state) => ({
            closeSubscreen: state.closeSubscreen,
            equipCosmetic: state.equipCosmetic,
            toggleRelicBan: state.toggleRelicBan,
            saveData: state.saveData,
            settings: state.settings,
            steamConnected: state.steamConnected
        }))
    );
    const [activeSectionId, setActiveSectionId] = useState<CollectionSectionId>('achievements');
    const uiGain = uiSfxGainFromSettings(settings.masterVolume, settings.sfxVolume);

    const sections = useMemo((): CollectionSection[] => {
        const achievements: CollectionEntry[] = ACHIEVEMENT_IDS.map((id) => {
            const def = ACHIEVEMENT_BY_ID[id];
            const earned = saveData.achievements[id] === true;
            const url = achievementArtUrl(id);
            return {
                id,
                title: def?.title ?? id,
                detail: def?.description ?? '',
                status: earned ? tr.s('Earned') : tr.s('Locked'),
                earned,
                art: url ? { url, kind: 'medallion', dim: !earned } : undefined
            };
        });

        // Feats (`feat-unlocks.ts`, DGE-024): each says what it asks and what it opens, earned or not.
        const feats: CollectionEntry[] = FEATS.map((feat) => {
            const earned = hasFeat(saveData, feat.id);
            return { id: feat.id, title: feat.name, detail: `${feat.condition} ${feat.unlocks}`, status: earned ? tr.s('Earned') : tr.s('Locked'), earned };
        });

        const honors: CollectionEntry[] = HONOR_UNLOCK_ORDER.map((id) => {
            const def = HONOR_UNLOCK_CATALOG[id];
            const earned = hasHonorUnlock(saveData, id);
            return { id, title: def.title, detail: def.description, status: earned ? tr.s('Earned') : tr.s('Locked'), earned };
        });

        // A card back shows its painting as a small card; an owned cosmetic is a button that puts it in its slot.
        // The backs lead the section (the slot a player sees most), then the crests, then the titles; catalog order within each.
        const slotOrder = { card_back: 0, crest: 1, title: 2 } as const;
        const cosmeticRows = [...getCosmeticCollectionRows(saveData)].sort((a, b) => slotOrder[a.slot] - slotOrder[b.slot]);
        const cosmetics: CollectionEntry[] = cosmeticRows.map((row) => {
            const owned = row.status === 'owned';
            return {
                id: row.id,
                title: row.title ?? row.label,
                detail: owned ? row.description : tr`${row.description} Earned by ${row.unlockSource}.`,
                status: row.equipped ? tr.s('Equipped') : owned ? tr.s('Owned') : tr.s('Locked'),
                earned: owned,
                ...(owned ? { cosmetic: { id: row.id, equipped: row.equipped } } : {}),
                ...(isCardBackId(row.id) ? { art: { url: cardBackPlateUrl(row.id), kind: 'card' as const, dim: !owned } } : {})
            };
        });

        const upgrades: CollectionEntry[] = getPermanentUpgradeRows(saveData).map((row) => ({
            id: row.id,
            title: row.title,
            detail: tr`${row.description} Reward: ${row.reward}.`,
            status:
                row.status === 'owned'
                    ? tr.s('Owned')
                    : tr`${row.progress.current}/${row.progress.target} · ${row.cost} marks`,
            earned: row.status === 'owned'
        }));

        // The ban list (`relic-ban-rules.ts`), held to the current rules: what the next run will keep.
        const bans = legalRelicBans(saveData.relicBans, GAME_RULES_VERSION);
        const cap = relicBanCap(GAME_RULES_VERSION);
        const rarityLabel = { common: tr.s('Common'), uncommon: tr.s('Uncommon'), rare: tr.s('Rare') } as const;
        // The demo (`content-lock.ts`): the list is closed and its held-back relics are named for the full game.
        const contentLock = getActiveContentLock();
        const heldBack = contentLock.relicBanListOpen ? [] : legalRelicBans(contentLock.heldBackRelicIds, GAME_RULES_VERSION);
        const pool = bannableRelics(GAME_RULES_VERSION);
        const demoRelics: CollectionEntry[] = pool.map((id) => {
            const text = relicText(id, { runRulesVersion: GAME_RULES_VERSION });
            const held = heldBack.includes(id);
            return {
                id,
                title: text.title,
                detail: text.body,
                status: held ? DEMO_LOCK_COPY.inFullGame() : rarityLabel[relicRarity(id, GAME_RULES_VERSION)],
                earned: !held,
                demoRelic: { id, heldBack: held },
                art: relicPlate(id, held)
            };
        });
        const relics: CollectionEntry[] = pool.map((id) => {
            const banned = bans.includes(id);
            const refusal = banned ? null : relicBanRefusal(bans, id, GAME_RULES_VERSION);
            const text = relicText(id, { runRulesVersion: GAME_RULES_VERSION });
            return {
                id,
                title: text.title,
                detail: text.body,
                status: banned ? tr.s('Banned') : refusal === 'cap' ? tr`Ban list full (${cap})` : refusal === 'rarity' ? tr.s('Keeps its rarity') : rarityLabel[relicRarity(id, GAME_RULES_VERSION)],
                earned: banned,
                relic: { id, banned, refused: refusal !== null },
                art: relicPlate(id, banned)
            };
        });

        return [
            { id: 'achievements', label: tr.s('Achievements'), kicker: tr.s('Achievement'), entries: achievements, earnedCount: achievements.filter((row) => row.earned).length },
            { id: 'feats', label: tr.s('Feats'), kicker: tr.s('Feat'), entries: feats, earnedCount: feats.filter((row) => row.earned).length },
            { id: 'honors', label: tr.s('Honors'), kicker: tr.s('Honor'), entries: honors, earnedCount: honors.filter((row) => row.earned).length },
            { id: 'cosmetics', label: tr.s('Cosmetics'), kicker: tr.s('Cosmetic'), entries: cosmetics, earnedCount: cosmetics.filter((row) => row.earned).length },
            { id: 'upgrades', label: tr.s('Upgrades'), kicker: tr.s('Permanent upgrade'), entries: upgrades, earnedCount: upgrades.filter((row) => row.earned).length },
            contentLock.relicBanListOpen
                ? { id: 'relics', label: tr.s('Relics'), kicker: tr.s('Store relic'), entries: relics, earnedCount: bans.length, badge: tr`${bans.length}/${cap} banned`, summary: tr`${bans.length} of ${cap} relics banned from the shelf. Press a relic to ban it or lift its ban; the next run you start keeps the list.` }
                : { id: 'relics', label: tr.s('Relics'), kicker: tr.s('Store relic'), entries: demoRelics, earnedCount: pool.length - heldBack.length, badge: DEMO_LOCK_COPY.relicsBadge(pool.length - heldBack.length, pool.length), summary: DEMO_LOCK_COPY.relicsSummary(heldBack.length) }
        ];
    }, [saveData]);

    // The medallions load with the screen, not with a run (nothing here is on the board): every page of the grid is warm.
    useEffect(warmAchievementArt, []);

    const activeSection = sections.find((section) => section.id === activeSectionId) ?? sections[0]!;
    const honorMarks = getMetaHonorMarks(saveData);

    return (
        <MetaShell
            eyebrow="Archive"
            label={tr.s("Collection")}
            onBack={() => {
                resumeUiSfxContext();
                playUiBackSfx(uiGain);
                closeSubscreen();
            }}
            subtitle={activeSection.summary ?? tr`${activeSection.earnedCount} of ${activeSection.entries.length} ${activeSection.label.toLowerCase()} · ${plural(honorMarks, { one: '{0} honor mark', other: '{0} honor marks' })} · ${collectionStorageNote({ isAchievements: activeSection.id === 'achievements', steamConnected, desktop: hasDesktopBridge() })}`}
            testId="collection-screen"
            title={tr.s("Collection")}
            toolbar={
                <SectionRail
                    activeId={activeSectionId}
                    controls="collection-entries"
                    idPrefix="collection-tab"
                    label={tr.s("Collection sections")}
                    onSelect={(id) => {
                        resumeUiSfxContext();
                        playUiClickSfx(uiGain);
                        setActiveSectionId(id as CollectionSectionId);
                    }}
                    options={sections.map((section) => ({
                        badge: section.badge ?? `${section.earnedCount}/${section.entries.length}`,
                        id: section.id,
                        label: section.label
                    }))}
                />
            }
        >
            <FittedGrid
                ariaLabel={activeSection.label}
                emptyState={tr`No ${activeSection.label.toLowerCase()} yet. Finish a run to start the archive.`}
                items={activeSection.entries}
                itemNoun={activeSection.label.toLowerCase()}
                keyForItem={(entry) => `${activeSection.id}:${entry.id}`}
                minColumnWidth={250}
                renderItem={(entry) => {
                    const body = (
                        <>
                            {entry.art ? (
                                <img alt="" aria-hidden="true" className={styles.cardArt} data-dim={entry.art.dim ? 'true' : 'false'} data-kind={entry.art.kind}
                                    decoding="async" draggable={false} src={entry.art.url} />
                            ) : null}
                            <span className={styles.cardHead}>
                                <span className={styles.cardKicker}>{activeSection.kicker}</span>
                                <span className={styles.cardStatus}>{entry.status}</span>
                            </span>
                            <strong className={styles.cardTitle}>{entry.title}</strong>
                            <p className={styles.cardBody}>{renderEmphasis(entry.detail)}</p>
                        </>
                    );
                    const relic = entry.relic;
                    const cosmetic = entry.cosmetic;
                    if (cosmetic) {
                        // An owned cosmetic's card is its pick: pressed, it goes in its slot (a card back onto the board).
                        return (
                            <button
                                aria-label={cosmetic.equipped ? tr`${entry.title}, in use` : tr`Use ${entry.title}`}
                                aria-pressed={cosmetic.equipped}
                                className={`${styles.card} ${styles.relicCard}`}
                                data-art={entry.art?.kind}
                                data-earned="true"
                                data-equipped={cosmetic.equipped ? 'true' : 'false'}
                                data-section={activeSection.id}
                                data-testid={`collection-cosmetic-${cosmetic.id}`}
                                onClick={() => {
                                    resumeUiSfxContext();
                                    playUiClickSfx(uiGain);
                                    equipCosmetic(cosmetic.id);
                                }}
                                title={plainText(entry.detail)}
                                type="button"
                            >
                                {body}
                            </button>
                        );
                    }
                    // A relic card is the ban toggle itself; a refused press is disabled rather than silent.
                    return relic ? (
                        <button
                            aria-label={relic.banned ? tr`Lift the ban on ${entry.title}` : tr`Ban ${entry.title} from the shelf`}
                            aria-pressed={relic.banned}
                            className={`${styles.card} ${styles.relicCard}`}
                            data-art={entry.art?.kind}
                            data-banned={relic.banned ? 'true' : 'false'}
                            data-section={activeSection.id}
                            data-testid={`collection-relic-${relic.id}`}
                            disabled={relic.refused}
                            onClick={() => {
                                resumeUiSfxContext();
                                playUiClickSfx(uiGain);
                                toggleRelicBan(relic.id);
                            }}
                            // The card clamps its description at three lines; the whole text stays one hover away.
                            title={plainText(entry.detail)}
                            type="button"
                        >
                            {body}
                        </button>
                    ) : (
                        <article className={styles.card} data-art={entry.art?.kind} data-earned={entry.earned ? 'true' : 'false'} data-held-back={entry.demoRelic ? (entry.demoRelic.heldBack ? 'true' : 'false') : undefined}
                            data-section={activeSection.id} data-testid={entry.demoRelic ? `collection-relic-${entry.demoRelic.id}` : undefined}>
                            {body}
                        </article>
                    );
                }}
                resetKey={activeSectionId}
                rowHeight={146}
                testId="collection-entries"
            />
        </MetaShell>
    );
};

export default CollectionScreen;
