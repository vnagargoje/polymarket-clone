import { useParams } from 'react-router';
import { MarketPage } from '~/components/market/market-page';

export default function CategorySubPage() {
    const { category, sub } = useParams<{ category: string; sub: string }>();
    return <MarketPage category={category} assetFilter={sub} />;
}
