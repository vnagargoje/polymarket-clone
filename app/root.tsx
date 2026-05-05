import {
    Links,
    Meta,
    Outlet,
    Scripts,
    ScrollRestoration,
    isRouteErrorResponse,
    useLoaderData,
    type LoaderFunctionArgs,
} from "react-router";
import "./globals.css";
import "@rainbow-me/rainbowkit/styles.css";
import { Navbar } from "~/components/layout/navbar";
import { Footer } from "~/components/layout/footer";
import QueryProvider from "~/providers/query-provider";
import { ThemeProvider } from "~/components/theme-provider";
import { Toaster } from "~/components/ui/toaster";
import { AppWeb3Provider } from "~/providers/web3-provider";
import { useWalletSync } from "~/hooks/use-wallet-sync";

const isDev = typeof process !== 'undefined' && process.env.NODE_ENV === 'development';

export async function loader(_: LoaderFunctionArgs) {
    return {
        ENV: {
            POLY_NATIVE_WALLET_FLOW: process.env.POLY_NATIVE_WALLET_FLOW ?? 'true',
        },
    };
}

/**
 * Mounts inside AppWeb3Provider + QueryProvider so wagmi hooks are available.
 * Syncs wallet address and live USDC balance into the global Zustand store.
 */
function WalletSyncGate({ children }: { children: React.ReactNode }) {
    useWalletSync();
    return <>{children}</>;
}

export function links() {
    return [
        { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
        { rel: "preconnect", href: "https://fonts.googleapis.com" },
        {
            rel: "preconnect",
            href: "https://fonts.gstatic.com",
            crossOrigin: "anonymous",
        },
        { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Inter:ital,opsz,wght@0,14..32,100..900;1,14..32,100..900&display=swap" },
    ];
}

export function Layout({ children }: { children: React.ReactNode }) {
    return (
        <html lang="en" className="dark" suppressHydrationWarning>
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <Meta />
                <Links />
            </head>
            <body className="font-sans antialiased min-h-screen bg-background" suppressHydrationWarning>
                <QueryProvider>
                    <AppWeb3Provider>
                        <ThemeProvider
                            attribute="class"
                            defaultTheme="dark"
                            enableSystem
                            disableTransitionOnChange
                        >
                            <WalletSyncGate>
                                <div className="relative flex min-h-screen flex-col">
                                    <Navbar />
                                    <div className="flex-1">{children}</div>
                                    <Footer />
                                </div>
                                <Toaster />
                            </WalletSyncGate>
                        </ThemeProvider>
                    </AppWeb3Provider>
                </QueryProvider>
                <ScrollRestoration />
                <Scripts />
            </body>
        </html>
    );
}

export default function App() {
    const { ENV } = useLoaderData<typeof loader>();
    return (
        <>
            <script
                dangerouslySetInnerHTML={{
                    __html: `window.ENV = ${JSON.stringify(ENV)}`,
                }}
            />
            <Outlet />
        </>
    );
}

export function ErrorBoundary({ error }: { error: unknown }) {
    let message = "Oops!";
    let details = "An unexpected error occurred.";
    let stack: string | undefined;

    if (isRouteErrorResponse(error)) {
        message = error.status === 404 ? "404" : "Error";
        details =
            error.status === 404
                ? "The requested page could not be found."
                : error.statusText || details;
    } else if (isDev && error && error instanceof Error) {
        details = error.message;
        stack = error.stack;
    }

    return (
        <main className="pt-16 p-4 container mx-auto">
            <h1>{message}</h1>
            <p>{details}</p>
            {stack && (
                <pre className="w-full p-4 overflow-x-auto">
                    <code>{stack}</code>
                </pre>
            )}
        </main>
    );
}
