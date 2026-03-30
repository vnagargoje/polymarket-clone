import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '../ui/dialog';
import { Button } from '../ui/button';
import { useStore } from '../../stores/useStore';

interface TermsModalProps {
    isOpen: boolean;
    onClose: () => void;
    onAccept: () => void;
}

export function TermsModal({ isOpen, onClose, onAccept }: TermsModalProps) {
    const { setTermsAccepted } = useStore();

    const handleAccept = () => {
        setTermsAccepted(true);
        onAccept();
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-[420px] bg-[#1a1b20] border-[#2D2D2D] text-white rounded-[20px] p-6 shadow-2xl">
                <DialogHeader className="space-y-3">
                    <DialogTitle className="text-[22px] font-bold text-white">
                        Trade on Polymarket
                    </DialogTitle>
                    <DialogDescription className="text-[15px] leading-relaxed text-gray-400 font-medium">
                        By trading, you agree to the <a href="#" className="text-blue-500 hover:underline">Terms of Use</a> and attest that you are not (i) a U.S. person; (ii) located in the United States, France or other restricted jurisdiction; and (iii) using a VPN or other measures to circumvent or attempt to circumvent restrictions. Polymarket reserves the right to put your wallet in close-only mode if you do not comply with these Terms.
                    </DialogDescription>
                </DialogHeader>

                <div className="flex gap-3 mt-8">
                    <Button
                        variant="outline"
                        onClick={onClose}
                        className="flex-1 h-[52px] rounded-[12px] bg-transparent border-[#2D2D2D] hover:bg-white/5 text-white font-bold text-[16px] transition-all"
                    >
                        Cancel
                    </Button>
                    <Button
                        onClick={handleAccept}
                        className="flex-1 h-[52px] rounded-[12px] bg-[#0094FF] hover:bg-[#0080EA] text-white font-bold text-[16px] shadow-[0_4px_20px_rgba(0,148,255,0.3)] transition-all"
                    >
                        Accept
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
