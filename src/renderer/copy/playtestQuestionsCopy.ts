import { tr } from '../../shared/i18n';

/**
 * The self-guided playtest's words (ST-8, `playtest-answers.ts`; the kit is `docs/product/PLAYTEST_KIT_RESEARCH_RULES.md`).
 * The questions are the kit's own wording, so the answers read like a facilitator's score sheet.
 */
export const PLAYTEST_COPY = {
    tag: tr.s('Playtest'),
    /** The run bar's tag on a phone, where "Playtest" does not fit beside a deep score. */
    tagShort: tr.s('Test'),
    tagAria: tr.s('Playtest on: a few questions will appear while you play'),
    welcomeTitle: tr.s('Thanks for playtesting'),
    welcomeLead: tr.s('Play the way you normally would. Now and then a short question will appear: at the store, after floors once you carry a relic, and after a run.'),
    welcomeAnswer: tr.s('Answer in your own words. There are no wrong answers, and you can skip any question.'),
    welcomePrivate: tr.s('Nothing leaves this device. Your answers are kept with your runs on this device only.'),
    welcomeReport: tr.s('When you are done, open Settings, About, Move progress, press Copy playtest report, and send the text to whoever invited you.'),
    welcomeStart: tr.s('Start playing'),
    normalBuildTitle: tr.s('The playtest needs the normal build'),
    normalBuildBody: tr.s('This address plays at the test pace, which skips floors and records nothing. Open the game without the test pace (no ?pace=fast) to take part in the playtest.'),
    normalBuildOk: tr.s('OK'),
    questionEyebrow: tr.s('Playtest question'),
    // R4, at a stop, before buying.
    predictTitle: tr.s('Relics for sale'),
    predictLead: tr.s('The store is selling these relics at this stop. Before you see the shelf, tell us what you think each one does.'),
    predictCount: (index: number, total: number): string => tr`Relic ${index} of ${total}`,
    predictQuestion: tr.s('In your own words: when would this kick in, and what would you notice in play?'),
    predictLabel: tr.s('Your guess'),
    save: tr.s('Save'),
    skip: tr.s('Skip'),
    // R6, after a floor clear.
    floorTitle: (floor: number): string => tr`Floor ${floor} cleared`,
    floorQuestion: tr.s('Did any of your relics do something on that floor? Which, and what?'),
    floorNone: tr.s('None'),
    floorWhatLabel: tr.s('What did it do? (optional)'),
    floorRelicsLabel: tr.s('Your relics'),
    continue: tr.s('Continue'),
    // R8 and ST-8, after the run.
    runEndTitle: tr.s('About your last run'),
    runEndRatingsLead: tr.s('For each relic you held, pick 1 (not at all) to 5 (very much).'),
    funQuestion: tr.s('How much did you enjoy having it?'),
    powerQuestion: tr.s('How much did it help your run?'),
    ratingAria: (question: string, value: number): string => tr`${question} ${value} of 5`,
    next: tr.s('Next'),
    builtQuestion: tr.s('Which relic did you build around, and why? What did it change?'),
    builtRelicLabel: tr.s('The relic'),
    builtNone: tr.s('None'),
    builtWhyLabel: tr.s('Why, and what it changed'),
    // Settings > About > Move progress.
    settingsOn: tr.s('The playtest is on: questions appear while you play. Copy the report and send it when you are done.'),
    endAction: tr.s('End playtest'),
    endConfirmTitle: tr.s('End the playtest?'),
    endConfirmBody: tr.s('Have you copied the report and sent it? Ending stops the questions. Your answers stay in the report.'),
    endConfirm: tr.s('End playtest'),
    endCancel: tr.s('Not yet'),
    endDone: tr.s('The playtest has ended. Thank you.')
} as const;
