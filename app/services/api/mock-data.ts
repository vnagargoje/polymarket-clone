import { Market } from '~/types';

export const MOCK_MARKETS: Market[] = [
    {
        id: '1',
        title: 'Will Bitcoin hit $100k in 2024?',
        description: 'This market resolves to "Yes" if Bitcoin trades above $100,000 on major exchanges before December 31, 2024.',
        category: 'Crypto',
        volume: 12500000,
        endDate: '2024-12-31T23:59:59Z',
        active: true,
        image: 'https://cryptologos.cc/logos/bitcoin-btc-logo.png',
        outcomes: [
            { id: '1-1', name: 'Yes', price: 0.65, volume: 8500000 },
            { id: '1-2', name: 'No', price: 0.35, volume: 4000000 },
        ],
    },
    {
        id: '2',
        title: 'US Presidential Election 2024 Winner',
        description: 'Predict the winner of the 2024 US Presidential Election.',
        category: 'Politics',
        volume: 45000000,
        endDate: '2024-11-05T00:00:00Z',
        active: true,
        image: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/a4/Flag_of_the_United_States.svg/2560px-Flag_of_the_United_States.svg.png',
        outcomes: [
            { id: '2-1', name: 'Republican', price: 0.52, volume: 24000000 },
            { id: '2-2', name: 'Democrat', price: 0.48, volume: 21000000 },
        ],
    },
    {
        id: '3',
        title: 'Super Bowl LIX Winner',
        description: 'Who will win Super Bowl LIX?',
        category: 'Sports',
        volume: 5600000,
        endDate: '2025-02-09T00:00:00Z',
        active: true,
        image: 'https://upload.wikimedia.org/wikipedia/en/thumb/a/a2/National_Football_League_logo.svg/1200px-National_Football_League_logo.svg.png',
        outcomes: [
            { id: '3-1', name: 'Chiefs', price: 0.18, volume: 1200000 },
            { id: '3-2', name: 'Eagles', price: 0.14, volume: 900000 },
            { id: '3-3', name: '49ers', price: 0.12, volume: 800000 },
            { id: '3-4', name: 'Field', price: 0.56, volume: 2700000 },
        ],
    },
    {
        id: '4',
        title: 'GTA VI Release Date',
        description: 'When will Grand Theft Auto VI be released?',
        category: 'Pop Culture',
        volume: 2300000,
        endDate: '2025-12-31T00:00:00Z',
        active: true,
        outcomes: [
            { id: '4-1', name: '2025', price: 0.75, volume: 1800000 },
            { id: '4-2', name: '2026 or later', price: 0.25, volume: 500000 },
        ],
    },
    {
        id: '5',
        title: 'Fed Interest Rate Cut in March?',
        description: 'Will the Federal Reserve cut interest rates in the March meeting?',
        category: 'Business',
        volume: 8900000,
        endDate: '2024-03-20T00:00:00Z',
        active: true,
        outcomes: [
            { id: '5-1', name: 'Yes', price: 0.22, volume: 2100000 },
            { id: '5-2', name: 'No', price: 0.78, volume: 6800000 },
        ],
    },
    {
        id: '6',
        title: 'Elon Musk Mars Landing 2029',
        description: 'Will SpaceX land humans on Mars by 2029?',
        category: 'Science',
        volume: 1200000,
        endDate: '2029-12-31T23:59:59Z',
        active: true,
        outcomes: [
            { id: '6-1', name: 'Yes', price: 0.10, volume: 400000 },
            { id: '6-2', name: 'No', price: 0.90, volume: 800000 },
        ],
    }
];
