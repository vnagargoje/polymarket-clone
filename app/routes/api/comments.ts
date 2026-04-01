import type { LoaderFunctionArgs } from "react-router";

const GAMMA_COMMENTS_URL = 'https://gamma-api.polymarket.com/comments';

export async function loader({ request }: LoaderFunctionArgs) {
    const url = new URL(request.url);
    const searchParams = url.searchParams;

    const gammaUrl = new URL(GAMMA_COMMENTS_URL);
    searchParams.forEach((value, key) => {
        gammaUrl.searchParams.set(key, value);
    });

    try {
        const response = await fetch(gammaUrl.toString(), {
            headers: {
                'Accept': 'application/json',
                'User-Agent': 'PolymarketWeb/1.0'
            }
        });

        if (!response.ok) {
            throw new Error(`Gamma API responded with ${response.status}`);
        }

        const data = await response.json();
        return Response.json(data);
    } catch (error) {
        console.error('Error fetching comments from Gamma:', error);
        return Response.json({ error: "Failed to fetch comments" }, { status: 500 });
    }
}
