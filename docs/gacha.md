# Gacha exchange

The Gacha page exchanges exactly ten duplicate copies for one random card of the selected tier: Discover, Champions or MVP. Choose quantities manually or use Auto-pick. Both modes protect one copy of each historical card in each tier. Selections cannot combine tiers. Auto-pick fills the ten-card selection in stable card-ID order; it does not spend anything until Exchange is pressed.

Collection editions use the album's existing exclusive finish rules: a completed losing run earns Discover copies; a championship earns Champions copies for its non-MVP players and one MVP copy for its MVP. Historical editions of a player are separate collectibles.

Every data-eligible historical card has equal probability of being the reward, regardless of rating, role, year, ownership or exchange history. A reward can repeat an owned or submitted card. Browser random values are sampled with rejection of the modulo tail, without pity or weighting. Rolls occur only when exchanging; rendering, navigation and refresh consume no random values.

The versioned, dataset-bound `cm:gacha` ledger stores the spent quantities and reward in one LocalStorage write before revealing the reward. Reload shows the saved latest reward. Failed saves spend nothing. Exchanges read the current validated tournament archive, recheck available duplicates and reject a stale exchange ledger. They share the archive's browser lock when Web Locks are available and recheck storage after asynchronous decoding.

Hall of Fame counts include earned cards, exchange debits and rewards. Completed tournament results, statistics, achievements and champion MVP awards remain historical facts: obtaining an MVP edition from Gacha does not award a tournament MVP or championship. History deletion removes earned credit without refunding spent duplicates; reimporting that history does not restore spent copies. Rewards remain in the exchange ledger. Existing history import/export contains tournament history only; Gacha exchanges are stored separately in this browser.

Implementation files:

- `src/features/gacha.ts`: inventory, selection, uniform draws, validation and storage transaction.
- `src/features/useGacha.ts`: saved-ledger state and cross-tab refresh.
- `src/features/Gacha.tsx` and `gacha.css`: page, quantity controls and saved reward.
- `src/App.tsx`: navigation and integration.
- `src/features/Progression.tsx`: shared card presentation and inventory-aware album.
- `tests/gacha.test.ts`: synthetic unit and transaction tests.
- `tests/e2e/gacha.spec.ts`: deterministic entropy and actual engine-generated completed runs using the prepared dataset, on desktop and mobile.

Validation commands and results are recorded in [Gacha QA](gacha-qa.md).
