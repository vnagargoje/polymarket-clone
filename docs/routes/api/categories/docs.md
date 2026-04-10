# Categories API Documentation

## app/routes/api/categories
- **Description**: This folder is the **"Trend Spotter."** It looks at all active markets and identifies which ones are the most popular (like Politics or Crypto). It then organizes these into a tidy list so the navigation bar at the top of the website can show the most relevant categories to the user automatically.
- **Subfolders**: None
- **Files**:
  - **loader.ts**
    - **Purpose**: Computes a list of trending "tags" based on real trading activity.
    - **Key Logic**: 
        1. Fetches the 500 most active markets from Gamma.
        2. Aggregates the volume for every tag.
        3. Sorts tags from highest volume to lowest.
        4. Caches the result in memory for 30 minutes.
    - **Code Snippet (Logic)**:
      ```typescript
      // Calculate dynamic categories from active event volume
      for (const event of events) {
          const eventVol = Number(event.volume) || 0;
          for (const tag of event.tags) {
              if (!tagStats[tag.label]) {
                  tagStats[tag.label] = { label: tag.label, volume: 0 };
              }
              tagStats[tag.label].volume += eventVol;
          }
      }
      ```
    - **APIs Used**: **Gamma API**, **Response.json**, **fetch**
    - **API Endpoints Used**:
      - `https://gamma-api.polymarket.com/events?closed=false&limit=500`:
        - **Work**: Fetches metadata for top active markets to calculate current trends.
        - **Implementation Snippet**:
          ```typescript
          const res = await fetch('https://gamma-api.polymarket.com/events?closed=false&limit=500', {
              headers: {
                  'Accept': 'application/json',
                  'User-Agent': 'PolymarketWeb/1.0'
              }
          });
          const events = await res.json();
          ```
