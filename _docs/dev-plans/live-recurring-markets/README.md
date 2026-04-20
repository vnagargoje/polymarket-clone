# Live Recurring Markets

## Goal

Surface Polymarket recurring live markets reliably and keep pricing as close to real time as possible without opening excessive websocket connections.

## Scope

- Add a dedicated recurring live market feed backed by Gamma `markets`.
- Keep the existing event feed intact for the broader homepage market list.
- Use one shared CLOB market websocket connection for all visible market cards and detail views.
- Fall back to batched polling when websocket connectivity is unavailable.

## Discovery Strategy

- Query Gamma `markets` for active, non-closed recurring markets.
- Detect recurring markets using recurring tags and series recurrence metadata.
- Transform recurring contracts into the app's existing `Market` shape.
- Render recurring markets in a dedicated homepage section and de-duplicate them from the main feed.

## Realtime Strategy

- Connect to `wss://ws-subscriptions-clob.polymarket.com/ws/market`.
- Subscribe with `assets_ids` and `custom_feature_enabled: true`.
- Consume `book`, `price_change`, `last_trade_price`, and `best_bid_ask` updates.
- Batch listener updates through a shared manager instead of opening one websocket per card.
- Use `/api/live-price/:tokenIds` as a single batched fallback poll when the websocket is disconnected.

## Verification

- Run `yarn typecheck`.
- Run `yarn lint`.
- Run `yarn build`.
- Confirm recurring live markets appear on the homepage and update without creating duplicate cards.