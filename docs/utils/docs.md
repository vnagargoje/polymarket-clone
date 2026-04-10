# Utils Documentation

## app/utils
- **Description**: This folder is the **"Swiss-Army-Knife"** of the application. It contains all the small, reusable tools that solve common problems—like formatting a date, calculating a currency value, or checking if a piece of data is valid. These utilities keep our code clean and reliable by preventing us from writing the same complicated logic over and over in different places.
- **Subfolders**: [validations](file:///c:/Projects/polymarket/polymarket-web/docs/utils/validations/docs.md)
- **Files**:
  - **utils.ts**
    - **Purpose**: A collection of general-purpose formatting and styling tools.
    - **Key Logic**: 
        1. **`cn` Helper**: Safely merges and deduplicates CSS classes for Tailwind.
        2. **Intl Formatters**: Uses the browser's internationalization API to turn raw numbers into pretty strings (like "$1.5M" or "JAN 12").
        3. **Data Helpers**: Includes lightweight fetchers for public profiles and trading positions.
    - **Code Snippet**:
      ```typescript
      // Formats large numbers into readable labels (K, M, B)
      export function formatNumber(num: number): string {
          if (num >= 1000000000) return (num / 1000000000).toFixed(2) + 'B';
          if (num >= 1000000) return (num / 1000000).toFixed(2) + 'M';
          return num.toLocaleString();
      }
      ```
    - **APIs Used**: **clsx**, **tailwind-merge**, **Intl.NumberFormat**

  - **asset-utils.ts**
    - **Purpose**: Specialized tools for identifying crypto assets (like Bitcoin or Ethereum) from text.
    - **Key Logic**: 
        1. **Keyword Mapping**: Scans market titles for tokens like "BTC" or "Solana" and maps them to their official trading symbols.
        2. **Price Extraction**: Uses **Regex** (Regular Expressions) to automatically pull "target prices" (like $100,000) directly out of market question titles.
    - **Code Snippet**:
      ```typescript
      // Extract the "price to beat" from a title string
      export function extractTargetPrice(title: string = ''): number | null {
          const match = title.match(/\$(\d{1,3}(,\d{3})*(\.\d+)?)/);
          if (match && match[1]) {
              return parseFloat(match[1].replace(/,/g, ''));
          }
          return null;
      }
      ```
    - **APIs Used**: **Regular Expressions**

  - **clobAuth.ts**
    - **Purpose**: Security configuration for blockchain signatures.
    - **Key Logic**: Defines the EIP-712 standard blueprints required for users to "sign" messages when they register or place trades.
    - **APIs Used**: **Viem (Address Type)**
