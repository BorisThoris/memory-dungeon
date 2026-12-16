# Achievements

Steamworks > Application > Stats & Achievements > Achievements. One row each, plus icons:

| API Name | Display Name | Description |
|---|---|---|
| ACH_FIRST_CLEAR | First Lantern | Complete your first level. |
| ACH_LEVEL_FIVE | Deep Delver | Reach level five in a single run. |
| ACH_SCORE_TEN_THOUSAND | Gold Mind | Score 10,000 total points in one run. |
| ACH_PERFECT_CLEAR | Perfect Memory | Clear a floor with zero mismatches and no powers that run. Pins are allowed. |
| ACH_LAST_LIFE | Last Turn Standing | Clear a floor with your last miss already spent. |
| ACH_ENDLESS_TEN | Abyssal Ten | Reach floor 10 in a single Endless run. |
| ACH_ENDLESS_CYCLE | Full Circuit | Reach floor 12 in one Endless run, the length of a full mutator cycle. |
| ACH_ENDLESS_TWENTY | Twenty Down | Reach floor 20 in a single Endless run. |
| ACH_SCORE_HUNDRED_THOUSAND | Vault Mind | Score 100,000 total points in one run. |
| ACH_STREAK_TEN | Unbroken Ten | Reach a ten-match clean streak in one run. |
| ACH_TRAIT_SCHOLAR | Trait Scholar | Match all four tile traits in a single run. |
| ACH_NO_POWERS_TEN | Bare Hands | Reach floor 10 in a run where you used no powers. |
| ACH_FIRST_FEVER | Fever | Break a chunk at the Fever rung of the chain. |
| ACH_CHUNK_FOUR | Fourfold | Take four pairs or more with a single chunk break - a Fever break at its cap. |
| ACH_EXTREME_FEVER | Extreme Fever | Clear a floor with the chain still at Fever when the last pair goes. |
| ACH_NOTHING_HELD_IT | Nothing held it | Watch a suit's last pairs drop with a break, without a match touching them. |
| ACH_CHAIN_REACTION | Chain reaction | Send a pop three waves deep: the wave walks on from where it stopped, and on again. |
| ACH_RUNS_FIVE | Five Descents | Finish five runs. |
| ACH_RUNS_TEN | Ten Descents | Finish ten runs. |
| ACH_RUNS_TWENTY_FIVE | Twenty-Five Descents | Finish twenty-five runs. |
| ACH_RUNS_FIFTY | Fifty Descents | Finish fifty runs. |
| ACH_RUNS_HUNDRED | A Hundred Descents | Finish a hundred runs. |
| ACH_REACH_KEEPER | The Keeper's Door | Reach floor 16, where the Keeper of Halls waits. |
| ACH_REACH_CARTOGRAPHER | The Cartographer's Table | Reach floor 26, where the Cartographer waits. |
| ACH_REACH_WARDEN | Before the Warden | Reach floor 40, where the Warden waits. |
| ACH_WARDEN_FELLED | Warden Felled | Clear floor 40 and fell the Warden. |
| ACH_ENDLESS_ENTERED | Past the Warden | Fell the Warden and descend into Endless. |
| ACH_DEPTH_FIVE | Depth 5 | Fell the Warden at Depth 5 or deeper. |
| ACH_DEPTH_TEN | Depth 10 | Fell the Warden at Depth 10 or deeper. |
| ACH_DEPTH_FIFTEEN | Depth 15 | Fell the Warden at Depth 15 or deeper. |
| ACH_DEPTH_TWENTY | Depth 20 | Fell the Warden at Depth 20, the deepest. |
| ACH_KIT_KEEPER | Packed for the Halls | Reach the Keeper of Halls on a run you started with a starting kit. |
| ACH_KIT_EVERY | Every Satchel | Clear a floor with each starting kit. |
| ACH_DAILY_CLEAR | Today's Mark | Clear a floor on your first attempt at Today's descent. |
| ACH_DAILY_WARDEN | The Day's Warden | Reach the Warden on your first attempt at Today's descent. |
| ACH_BANNED_WARDEN | Barred Path | Fell the Warden on a run with relics on your ban list. |
| ACH_FULL_HANDS | Full Hands | Hold four relics at once. |
| ACH_RELIC_CHORUS | Three Voices | Have three different relics trigger on one floor. |
| ACH_PENDULUM_FULL | Fourth Swing | Have the Pendulum light a partner four times on one floor. |
| ACH_KEEPER_NO_MISS | Clean Halls | Clear the Keeper of Halls’ floor without a miss. |
| ACH_CARTOGRAPHER_NO_MISS | True Chart | Clear the Cartographer’s floor without a miss. |
| ACH_WARDEN_NO_MISS | Unblinking | Fell the Warden without a miss on its floor. |
| ACH_CHAIN_THIRTY | Thirty Links | Build a chain of thirty matches in one run. |
| ACH_THREE_MUTATORS_NO_MISS | Unshaken | Clear a floor with three mutators live, without a miss. |
| ACH_PAR_FIFTEEN_UNDER | Fifteen Under | Clear a floor fifteen turns under its par. |
| ACH_ZONE_FOUR_PERFECT | Whole Zone | Ignite a Zone of four pairs or more and match every pair in it. |
| ACH_CONFLUENCE_NO_MISS | Two Skies | Clear a confluence of two realms without a miss. |
| ACH_REALM_DEPTH_TEN | Ten Deep | Go ten deep into one realm: depth X on its door. |
| ACH_FLOOR_GOLD_HUNDRED | Hundredfold Clear | Earn 100 gold or more from one floor clear. |

49 achievements. Every one the game can award is listed; an API name
missing from the dashboard makes that unlock fail at the Steam boundary.

Icons: `<API Name>_ACHIEVED.jpg` and `<API Name>_UNACHIEVED.jpg`, 256x256 (Steam's bulk-upload names; see the script's docstring).
