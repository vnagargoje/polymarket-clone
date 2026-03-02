import type { LoaderFunctionArgs } from "react-router";

// Helper to generate mock chart history
function generateMockHistory(tokenId: string) {
    const history = [];
    const now = Math.floor(Date.now() / 1000);

    // TARIFF MARKET (32229): Long history (May -> Feb), Low then Spike
    if (tokenId.startsWith('32229')) {
        const days = 300; // Approx 10 months
        let price = 0.05; // Start low at 5%

        for (let i = days; i >= 0; i--) {
            const time = now - (i * 24 * 60 * 60);

            // Simulation logic matching the screenshot
            if (i > 90) {
                // May to Nov: Flat low with noise
                price = 0.02 + (Math.random() * 0.04);
            } else if (i > 30) {
                // Dec to Jan: Gradual rise
                price = 0.10 + (Math.random() * 0.10) + ((90 - i) * 0.005);
            } else {
                // Feb: Sharp spike to ~90%
                price = 0.40 + ((30 - i) * 0.02); // Linear rise to 1.0ish
                // Cap at 0.89 with noise
                if (price > 0.85) price = 0.89 + (Math.random() * 0.02 - 0.01);
            }

            history.push({ t: time, p: Math.min(0.99, Math.max(0.01, price)) });
        }
        return { history };
    }

    // DEFAULT MOCK: 30 days random walk
    let price = 0.5;
    for (let i = 30; i >= 0; i--) {
        const time = now - (i * 24 * 60 * 60);
        price = price + (Math.random() - 0.5) * 0.1;
        price = Math.max(0.01, Math.min(0.99, price));
        history.push({ t: time, p: price });
    }
    return { history };
}

export async function loader({ params }: LoaderFunctionArgs) {
    const { tokenId } = params;

    if (!tokenId) {
        return Response.json({ error: "Token ID is required" }, { status: 400 });
    }

    // HANDLE MOCK TOKENS & HERO MARKETS
    if (tokenId.startsWith('mock-') || tokenId.startsWith('32228') || tokenId.startsWith('32229')) {
        return Response.json(generateMockHistory(tokenId));
    }

    try {
        // interval=1d is standard for the chart view we have
        const response = await fetch(
            `https://clob.polymarket.com/prices-history?interval=1d&market=${tokenId}`,
            {
                headers: {
                    'Accept': 'application/json',
                    'User-Agent': 'PolymarketWeb/1.0'
                }
            }
        );

        if (!response.ok) {
            throw new Error(`CLOB API error: ${response.status}`);
        }

        const data = await response.json();
        return Response.json(data);
    } catch (error) {
        console.error("Error fetching price history:", error);
        return Response.json(
            { error: "Failed to fetch price history" },
            { status: 500 }
        );
    }
}
