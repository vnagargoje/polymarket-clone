import { useParams } from 'react-router';
import { MarketPage } from '~/components/market/market-page';

export default function CategoryPage() {
    const { category } = useParams<{ category: string }>();
    return <MarketPage category={category} assetFilter={null} />;
}
