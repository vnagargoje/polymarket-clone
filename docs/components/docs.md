# Components Root Documentation

## app/components
- **Description**: The primary directory for all UI components, organized by feature-set and usability.
- **Subfolders**: `auth`, `layout`, `market`, `Modals`, `portfolio`, `skeleton`, `ui`, `wallet`
- **Files**:
  - **theme-provider.tsx**
    - **Purpose**: Global theme management (Dark/Light mode).
    - **Key Logic**: Wraps the application in a `NextThemesProvider` to handle client-side theme switching and persistence.
    - **APIs Used**: **next-themes**, **ThemeProvider**
