# Layout Documentation

## app/components/layout
- **Description**: Contains the "Skeletal" components of the app—the header, navigation, and sidebar that remain visible while browsing different pages.
- **Subfolders**: `navbar`, `sidebar`
- **Files**:
  - **navbar/navbar.tsx**
    - **Purpose**: The horizontal navigation bar at the top of every page.
    - **Key Logic**: 
        1. Fetches "Trending Categories" from the API to show in the center.
        2. Monitors wallet connection status to show either a "Login" or "Profile" button.
        3. Persists the user's search query across pages.
    - **APIs Used**: **useStore**, **useAccount**

  - **sidebar/sidebar.tsx**
    - **Purpose**: A collapsible vertical menu for secondary navigation (Settings, Help, etc.).
    - **Key Logic**: Uses a "Responsive" design to hide itself on mobile devices and reappear as a slide-out drawer.
    - **APIs Used**: **Shadcn UI (Sheet)**, **Lucide Icons**
