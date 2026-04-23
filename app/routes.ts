import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
    index("routes/_index.tsx"),
    route("event/:slug", "routes/market/$id.tsx", { id: "market-event" }),
    route("market/:id", "routes/market/$id.tsx", { id: "market-detail" }),
    route("portfolio", "routes/portfolio.tsx"),

    route("api/markets", "routes/api/markets/loader.ts"),
    route("api/sidebar-filters", "routes/api/sidebar-filters/loader.ts"),
    route("api/categories", "routes/api/categories/loader.ts"),
    route("api/markets/:id", "routes/api/markets/$id.tsx", { id: "api-market-detail" }),
    route("api/markets/:id/holders", "routes/api/markets/$id_.holders.tsx"),
    route("api/markets/:id/positions", "routes/api/markets/$id_.positions.tsx"),
    route("api/markets/:id/activity", "routes/api/markets/$id_.activity.tsx"),
    route("api/markets/:id/related", "routes/api/markets/$id_.related.tsx"),
    route("api/price-history/:tokenId", "routes/api/price-history/$tokenId.tsx"),
    route("api/live-price/:tokenId", "routes/api/live-price/$tokenId.tsx"),
    route("api/orderbook/:tokenId", "routes/api/orderbook/$tokenId.tsx"),
    route("api/search", "routes/api/search.ts"),
    route("api/comments", "routes/api/comments.ts"),
    route("api/stats", "routes/api/stats.ts"),
    route("api/rpc", "routes/api/rpc.ts"),
    route("api/server-time", "routes/api/server-time.tsx"),
    route("api/crypto/price", "routes/api/crypto/price.ts"),
    route("api/crypto/history", "routes/api/crypto/history.ts"),

    route(":category", "routes/$category.tsx"),
    route(":category/:sub", "routes/$category.$sub.tsx"),
    route(":category/:sub/:leaf", "routes/$category.$sub.$leaf.tsx"),
] satisfies RouteConfig;
