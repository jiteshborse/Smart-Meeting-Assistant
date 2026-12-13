import { Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { Button } from './ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger
} from './ui/dropdown-menu';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Badge } from './ui/badge';
import { useAuthStore } from '../stores/authStore';
import { OrganizationSwitcher } from './teams/OrganizationSwitcher';
import { SearchBar } from './search/SearchBar';
import { useTheme } from './ThemeProvider';
import { useNetworkStatus } from '../hooks/useNetworkStatus';
import {
    Menu,
    LogOut,
    Sun,
    Moon,
    LayoutDashboard,
    FolderKanban,
    Calendar,
    Settings,
    Mic,
    WifiOff,
    Sparkles,
    User
} from 'lucide-react';
import { Sheet, SheetContent, SheetTrigger } from './ui/sheet';
import { PerformanceMonitor } from '../monitoring/PerformanceMonitor';
import { useState, useEffect } from 'react';

const NAV_ITEMS = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, exact: true },
    { to: '/meetings', label: 'Meetings', icon: FolderKanban, exact: false },
    { to: '/calendar', label: 'Calendar', icon: Calendar, exact: false },
    { to: '/settings', label: 'Settings', icon: Settings, exact: false },
];

export default function Layout() {
    const { user, signOut } = useAuthStore();
    const { resolvedTheme, toggleTheme } = useTheme();
    const { isOnline } = useNetworkStatus();
    const navigate = useNavigate();
    const location = useLocation();
    const [mobileOpen, setMobileOpen] = useState(false);

    const [showPerfMonitor, setShowPerfMonitor] = useState(false);
    useEffect(() => {
        if (import.meta.env.DEV) {
            const handler = (e: KeyboardEvent) => {
                if (e.ctrlKey && e.shiftKey && e.key === 'P') setShowPerfMonitor(v => !v);
            };
            window.addEventListener('keydown', handler);
            return () => window.removeEventListener('keydown', handler);
        }
    }, []);

    const handleLogout = async () => {
        await signOut();
        navigate('/login');
    };

    const isActive = (to: string, exact: boolean) => {
        if (exact) return location.pathname === to;
        return location.pathname.startsWith(to);
    };

    const userInitials = (user?.user_metadata?.full_name || user?.email || 'U')
        .split(' ')
        .map((s: string) => s[0])
        .join('')
        .toUpperCase()
        .slice(0, 2);

    return (
        <div className="min-h-screen bg-background flex flex-col">
            {/* Sticky Glass Header */}
            <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur-md">
                <div className="container mx-auto px-4 h-16 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        {/* Mobile Menu */}
                        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                            <SheetTrigger asChild className="lg:hidden">
                                <Button variant="ghost" size="icon" aria-label="Open menu">
                                    <Menu className="h-5 w-5" />
                                </Button>
                            </SheetTrigger>
                            <SheetContent side="left" className="w-72">
                                <div className="flex items-center gap-2 font-bold text-lg mb-6">
                                    <div className="h-8 w-8 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
                                        <Sparkles className="h-4 w-4" />
                                    </div>
                                    <span>Smart Meeting</span>
                                </div>
                                <div className="mb-4">
                                    <SearchBar />
                                </div>
                                <nav className="flex flex-col gap-1">
                                    {NAV_ITEMS.map(({ to, label, icon: Icon, exact }) => {
                                        const active = isActive(to, exact);
                                        return (
                                            <Link
                                                key={to}
                                                to={to}
                                                onClick={() => setMobileOpen(false)}
                                                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                                                    active
                                                        ? 'bg-primary/10 text-primary'
                                                        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                                }`}
                                            >
                                                <Icon className="h-4 w-4" />
                                                {label}
                                            </Link>
                                        );
                                    })}
                                    <Button
                                        className="mt-4 w-full"
                                        onClick={() => {
                                            setMobileOpen(false);
                                            navigate('/meetings/new');
                                        }}
                                    >
                                        <Mic className="h-4 w-4 mr-2" />
                                        New Meeting
                                    </Button>
                                </nav>
                            </SheetContent>
                        </Sheet>

                        {/* Brand Logo */}
                        <Link to="/" className="flex items-center gap-2.5 font-bold text-lg tracking-tight">
                            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center shadow-sm">
                                <Sparkles className="h-4 w-4" />
                            </div>
                            <span className="hidden sm:inline bg-gradient-to-r from-foreground to-foreground/75 bg-clip-text">
                                Smart Meeting
                            </span>
                        </Link>

                        {/* Desktop Navigation */}
                        <nav className="hidden lg:flex items-center gap-1 ml-4">
                            {NAV_ITEMS.map(({ to, label, icon: Icon, exact }) => {
                                const active = isActive(to, exact);
                                return (
                                    <Link
                                        key={to}
                                        to={to}
                                        className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                                            active
                                                ? 'bg-primary/10 text-primary'
                                                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                                        }`}
                                    >
                                        <Icon className="h-4 w-4" />
                                        {label}
                                    </Link>
                                );
                            })}
                        </nav>
                    </div>

                    {/* Global Search */}
                    <div className="hidden md:flex flex-1 justify-center max-w-md px-2">
                        <SearchBar />
                    </div>

                    {/* Right side actions */}
                    <div className="flex items-center gap-2">
                        {!isOnline && (
                            <Badge variant="destructive" className="gap-1 text-xs">
                                <WifiOff className="h-3 w-3" />
                                Offline
                            </Badge>
                        )}

                        <Button
                            size="sm"
                            onClick={() => navigate('/meetings/new')}
                            className="hidden sm:inline-flex shadow-sm"
                        >
                            <Mic className="h-4 w-4 mr-1.5" />
                            New Meeting
                        </Button>

                        <div className="hidden xl:block">
                            <OrganizationSwitcher />
                        </div>

                        {/* Theme toggle */}
                        <Button
                            variant="ghost"
                            size="icon"
                            onClick={toggleTheme}
                            title={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} mode`}
                            aria-label="Toggle theme"
                        >
                            {resolvedTheme === 'dark' ? (
                                <Sun className="h-4 w-4 text-amber-400" />
                            ) : (
                                <Moon className="h-4 w-4" />
                            )}
                        </Button>

                        {/* User menu */}
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="ghost" className="relative h-9 w-9 rounded-full">
                                    <Avatar className="h-9 w-9 border">
                                        <AvatarFallback className="bg-primary/10 text-primary font-semibold text-xs">
                                            {userInitials}
                                        </AvatarFallback>
                                    </Avatar>
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                                <DropdownMenuLabel className="font-normal">
                                    <div className="flex flex-col space-y-1">
                                        <p className="text-sm font-medium leading-none">
                                            {user?.user_metadata?.full_name || 'Account'}
                                        </p>
                                        <p className="text-xs leading-none text-muted-foreground truncate">
                                            {user?.email}
                                        </p>
                                    </div>
                                </DropdownMenuLabel>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => navigate('/settings?tab=profile')}>
                                    <User className="mr-2 h-4 w-4" />
                                    Profile & Preferences
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => navigate('/settings?tab=team')}>
                                    <Settings className="mr-2 h-4 w-4" />
                                    Workspace & Settings
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={handleLogout} className="text-red-600 dark:text-red-400">
                                    <LogOut className="mr-2 h-4 w-4" />
                                    Logout
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>
            </header>

            {/* Main content */}
            <main className="flex-1 container mx-auto px-4 py-6">
                <Outlet />
            </main>

            <PerformanceMonitor show={showPerfMonitor} />
        </div>
    );
}
