"use client"

import * as React from "react"
import {
    LogOut,
    Settings,
    Copy,
    Check,
} from "lucide-react"
import { useAccount, useDisconnect, useEnsAvatar } from "wagmi"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { Avatar, AvatarFallback, AvatarImage } from "~/components/ui/avatar"
import { Button } from "~/components/ui/button"

export function UserDropdown() {
    const { address } = useAccount()
    const { disconnect } = useDisconnect()
    const { data: ensAvatar } = useEnsAvatar({ name: address })
    const [copied, setCopied] = React.useState(false)

    const truncatedAddress = address
        ? `${address.slice(0, 6)}...${address.slice(-4)}`
        : "Connect Wallet"

    const copyAddress = (e: React.MouseEvent) => {
        e.preventDefault()
        e.stopPropagation()
        if (address) {
            navigator.clipboard.writeText(address)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        }
    }

    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Avatar className="w-9 h-9 border-2 border-[#16171d] ring-1 ring-border/20 cursor-pointer hover:ring-surge-purple/50 transition-all shadow-md">
                    {ensAvatar && <AvatarImage src={ensAvatar} />}
                    <AvatarFallback className="bg-surge-purple/10 text-surge-purple text-[10px] font-black">
                        {address?.slice(2, 4).toUpperCase() || 'JD'}
                    </AvatarFallback>
                </Avatar>
            </DropdownMenuTrigger>

            <DropdownMenuContent align="end" sideOffset={12} className="w-[280px] bg-[#1a1c22] border-border/60 p-2 shadow-2xl rounded-2xl backdrop-blur-xl">
                {/* User Header */}
                <div className="flex items-center justify-between p-3 mb-1">
                    <div className="flex items-center gap-3">
                        <Avatar className="w-10 h-10 border border-border/40 shadow-sm">
                            {ensAvatar && <AvatarImage src={ensAvatar} />}
                            <AvatarFallback className="bg-surge-purple/10 text-surge-purple text-xs font-black">
                                {address?.slice(2, 4).toUpperCase()}
                            </AvatarFallback>
                        </Avatar>
                        <div className="flex flex-col">
                            <span className="text-[14px] font-black text-foreground leading-tight">{truncatedAddress}</span>
                            <div className="flex items-center gap-1.5 group cursor-pointer" onClick={copyAddress}>
                                <span className="text-[12px] font-bold text-muted-foreground group-hover:text-foreground transition-colors">
                                    {truncatedAddress}
                                </span>
                                {copied ? (
                                    <Check className="w-3 h-3 text-surge-green" />
                                ) : (
                                    <Copy className="w-3 h-3 text-muted-foreground group-hover:text-foreground transition-colors" />
                                )}
                            </div>
                        </div>
                    </div>
                    {/* <Button variant="ghost" size="icon" className="w-8 h-8 rounded-full hover:bg-white/5 text-muted-foreground">
                        <Settings className="w-4 h-4" />
                    </Button> */}
                </div>

                <DropdownMenuSeparator className="bg-border/30 mx-2" />

                {/* Logout Button */}
                <DropdownMenuItem
                    onSelect={() => disconnect()}
                    className="flex items-center gap-3 py-2 px-3 focus:bg-red-500/10 text-surge-red rounded-xl cursor-pointer"
                >
                    <LogOut className="w-4 h-4" />
                    <span className="text-[13px] font-black">Logout</span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}
