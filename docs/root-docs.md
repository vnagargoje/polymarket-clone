# Main Application Files (Root)

## app/
- **Description**: This folder contains the **"Heart & Engine"** of the application. These root-level files act as the starting line where the entire website is built, configured, and launched. They handle the "Bootstrapping" process—making sure the server and the browser are in perfect sync before the user sees the first pixel.
- **Subfolders**: `components`, `hooks`, `providers`, `routes`, `services`, `stores`, `types`, `utils`
- **Files**:
  - **root.tsx**
    - **Purpose**: The **"Outer Shell"** or Global Layout of the entire application.
    - **Key Logic**: 
        1. **Global Wrapper**: Wraps every single page with the Navbar, Footer, and Toast notifications.
        2. **Central Providers**: Injects the fundamental layers of the app, including **Web3 (Wallet)**, **React Query (Data)**, and **Theme (Dark Mode)**.
        3. **Error Safety**: Contains the "Boundary" logic that catches crashes and shows a friendly "Oops!" error page instead of a white screen.
    - **Code Snippet**:
      ```tsx
      // The master layout that every page inherits
      export function Layout({ children }) {
          return (
              <html lang="en" className="dark">
                  <body>
                      <QueryProvider>
                          <AppWeb3Provider>
                              <ThemeProvider defaultTheme="dark">
                                  <Navbar />
                                  <div className="flex-1">{children}</div>
                                  <Footer />
                              </ThemeProvider>
                          </AppWeb3Provider>
                      </QueryProvider>
                  </body>
              </html>
          );
      }
      ```
    - **APIs Used**: **React Router**, **QueryProvider**, **AppWeb3Provider**

  - **routes.ts**
    - **Purpose**: The **"GPS / Map"** of the application.
    - **Key Logic**: Maps URL paths (like `/market/123`) to the specific code files that handle those pages or API requests. It acts as the traffic controller for the entire site.
    - **Code Snippet**:
      ```typescript
      // Configuring the URL structure
      export default [
          index("routes/_index.tsx"), // The Home Page
          route("market/:id", "routes/market/$id.tsx"), // Market Details
          route("api/stats", "routes/api/stats.ts"), // Backend Stats API
      ] satisfies RouteConfig;
      ```
    - **APIs Used**: **@react-router/dev/routes**

  - **entry.client.tsx** & **entry.server.tsx**
    - **Purpose**: The **"Front Door"** (Client) and **"Back Kitchen"** (Server).
    - **Key Logic**: 
        1. **Server Entry**: Generates the initial HTML on the server so the site is fast and searchable (SEO).
        2. **Client Entry**: Takes that server-made HTML and "Hydrates" it (makes it clickable and alive) once it hits the user's browser.
    - **APIs Used**: **hydrateRoot**, **renderToPipeableStream**

  - **globals.css**
    - **Purpose**: The **"Permanent Style Guide"**.
    - **Key Logic**: Sets the global background colors, typography (Inter font), and Tailwind CSS base rules that define the "Dark/Glassmorphism" look of the app.
    - **APIs Used**: **Tailwind CSS**, **Google Fonts**
