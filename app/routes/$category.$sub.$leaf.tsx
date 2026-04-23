import { useParams } from 'react-router';
import { MarketPage } from '~/components/market/market-page';

export default function CategoryLeafPage() {
    const { category, leaf } = useParams<{ category: string; sub: string; leaf: string }>();
    // leaf is the deepest segment — always drives the market filter
    return <MarketPage category={category} assetFilter={leaf} />;
}
