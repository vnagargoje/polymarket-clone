import { Link } from 'react-router';
import { Github, Twitter } from 'lucide-react';

export function Footer() {
    return (
        <footer className="w-full border-t bg-background py-6 md:py-0">
            <div className="container max-w-screen-xl mx-auto flex flex-col items-center justify-between gap-4 md:h-24 md:flex-row px-4 md:px-6 lg:px-8">
                <div className="flex flex-col items-center gap-4 md:flex-row md:gap-2 md:px-0">
                    <p className="text-center text-sm leading-loose text-muted-foreground md:text-left">
                        Built by <span className="font-semibold underline underline-offset-4">Polymarket Web</span>.
                        The source code is waiting for you.
                    </p>
                </div>
                <div className="flex items-center gap-4">
                    <Link to="#" className="text-muted-foreground hover:text-foreground">
                        <Twitter className="h-5 w-5" />
                    </Link>
                    <Link to="#" className="text-muted-foreground hover:text-foreground">
                        <Github className="h-5 w-5" />
                    </Link>
                </div>
            </div>
        </footer>
    );
}
