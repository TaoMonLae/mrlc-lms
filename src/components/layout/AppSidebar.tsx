import { 
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarFooter,
  SidebarRail,
  useSidebar
} from "@/components/ui/sidebar";
import { NAVIGATION_ITEMS, ROLE_NAV, isNavGroup } from "@/src/lib/navigation";
import { LogOut, User, ChevronDown, PanelLeftClose, ChevronsUpDown } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, DropdownMenuGroup } from "@/components/ui/dropdown-menu";
import { useUser } from "@/src/lib/permissions";
import { useSettings } from "@/src/providers/SettingsProvider";
import { useAuth } from "@/src/providers/AuthProvider";
import { isMrlcKiosk } from "@/src/lib/kiosk";
import { useChat } from "@/src/providers/ChatProvider";
import { useSocial } from "@/src/providers/SocialProvider";
import "./AppSidebar.css";
import { ProfilePhotoUploader } from "@/src/components/profile/ProfilePhotoUploader";

export function AppSidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useUser();
  const { logout } = useAuth();
  const { schoolProfile, brandingSettings } = useSettings();
  const { unreadCount } = useChat();
  const { unreadCount: socialUnreadCount } = useSocial();
  const { isMobile, setOpenMobile, state: sidebarState, toggleSidebar } = useSidebar();
  const closeOnMobile = () => { if (isMobile) setOpenMobile(false); };
  const isNavItemVisible = (item: { url: string }) =>
    item.url !== '/student/duty-expenses' || user?.boardingType === 'BOARDING';

  // Exactly one nav item may be highlighted: the LONGEST url that prefix-matches
  // the current path. Plain prefix matching lit up both "Gradebook" (/gradebook)
  // and "Class Performance" (/gradebook/reports) at the same time.
  const activeUrl = useMemo(() => {
    const grouped = user ? ROLE_NAV[user.role] : undefined;
    const urls = grouped
      ? grouped.flatMap((e) => (isNavGroup(e) ? e.items.filter(isNavItemVisible).map((i) => i.url) : [e.url]))
      : NAVIGATION_ITEMS.filter((i) => user && (!i.roles || i.roles.includes(user.role))).map((i) => i.url);
    const matches = urls.filter((u) => location.pathname === u || location.pathname.startsWith(u + '/'));
    return matches.sort((a, b) => b.length - a.length)[0] ?? null;
  }, [user, location.pathname]);

  const isPathActive = (url: string) => url === activeUrl;

  // Nav items with a live unread/new-activity badge (mirrors Chat's pattern
  // for any other feature that tracks unseen activity, e.g. Social Space).
  const navBadgeCount = (url: string): number => {
    if (url === '/chat') return unreadCount;
    if (url === '/social') return socialUnreadCount;
    return 0;
  };

  const filteredNavItems = NAVIGATION_ITEMS.filter(item => {
    if (!user) return false;
    if (!item.roles) return true; // Show to everyone if no roles defined
    return item.roles.includes(user.role);
  });

  // Grouped sidebar for roles that have one (admin/teacher/student).
  const groupedNav = user ? ROLE_NAV[user.role] : undefined;

  // Nav groups behave as an accordion: opening one collapses the others.
  // The group containing the current page opens by default; the choice is
  // remembered for the session.
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(sessionStorage.getItem('nav_open_groups') || '{}'); } catch { return {}; }
  });
  const toggleGroup = (label: string, fallbackOpen: boolean) => {
    setOpenGroups((prev) => {
      const opening = !(prev[label] ?? fallbackOpen);
      // Explicitly close every group, then open the clicked one if requested —
      // recording false for all labels also suppresses the active-route fallback.
      const next: Record<string, boolean> = {};
      for (const entry of groupedNav ?? []) {
        if (isNavGroup(entry)) next[entry.label] = false;
      }
      next[label] = opening;
      try { sessionStorage.setItem('nav_open_groups', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
  };

  // When navigation lands on a page whose group is collapsed (e.g. via search
  // or a dashboard link), open that group — accordion-style.
  useEffect(() => {
    if (!groupedNav || !activeUrl) return;
    const owner = groupedNav.find((e) => isNavGroup(e) && e.items.some((i) => i.url === activeUrl));
    if (!owner || !isNavGroup(owner)) return;
    setOpenGroups((prev) => {
      if (prev[owner.label]) return prev;
      const next: Record<string, boolean> = {};
      for (const entry of groupedNav) if (isNavGroup(entry)) next[entry.label] = false;
      next[owner.label] = true;
      try { sessionStorage.setItem('nav_open_groups', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeUrl]);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <Sidebar collapsible="icon" className="school-sidebar border-r border-academic-navy bg-academic-navy-deep text-white/75 [&>[data-slot=sidebar-inner]]:bg-academic-navy-deep [&>[data-slot=sidebar-inner]]:text-white/75" aria-label="Main application navigation">
      <SidebarHeader className="school-sidebar-header flex h-[72px] items-center border-b border-white/15 px-5 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
        <div className="flex items-center gap-3 font-semibold group-data-[collapsible=icon]:gap-0">
          {brandingSettings.logoUrl ? (
            <img src={brandingSettings.logoUrl} alt={schoolProfile.shortName} className="size-10 shrink-0 bg-card object-contain p-0.5" />
          ) : (
            <div className="flex size-10 shrink-0 items-center justify-center border border-white/30 bg-card text-base font-bold text-academic-navy-deep">
              {schoolProfile.name.charAt(0)}
            </div>
          )}
          <div className="flex flex-col gap-1 overflow-hidden leading-tight transition-all duration-200 group-data-[collapsible=icon]:w-0 group-data-[collapsible=icon]:opacity-0">
            <span className="line-clamp-2 max-w-[155px] text-[11px] font-semibold uppercase leading-[1.12] tracking-[0.035em] text-white">{schoolProfile.name}</span>
            <span className="text-[11px] font-medium uppercase leading-none tracking-[0.1em] text-academic-gold">{schoolProfile.shortName}</span>
          </div>
        </div>
      </SidebarHeader>
      <SidebarContent className="school-sidebar-content px-3 py-5 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-2">
        <SidebarGroup className="group-data-[collapsible=icon]:p-0">
          <div className="school-nav-heading group-data-[collapsible=icon]:hidden"><SidebarGroupLabel>Workspace</SidebarGroupLabel><button type="button" onClick={toggleSidebar} aria-label={isMobile ? "Close navigation" : "Collapse navigation"} title={isMobile ? "Close navigation" : "Collapse navigation"}><PanelLeftClose size={15} /></button></div>
          <SidebarGroupContent>
            <SidebarMenu className="space-y-0.5">
              {groupedNav ? (
                // ── Grouped navigation (admin / teacher / student) ────────
                groupedNav.map((entry, index) => {
                  const showSection = Boolean(entry.section) && entry.section !== groupedNav[index - 1]?.section && !(sidebarState === 'collapsed' && !isMobile);
                  const node = (() => {
                  if (!isNavGroup(entry)) {
                    return (
                      <SidebarMenuItem key={entry.title}>
                        <SidebarMenuButton
                          render={<Link to={entry.url} onClick={closeOnMobile} />}
                          isActive={isPathActive(entry.url)}
                          aria-current={isPathActive(entry.url) ? "page" : undefined}
                          tooltip={entry.title}
                          className="school-nav-row"
                        >
                          <entry.icon className="size-4 opacity-75" />
                          <span className="text-[13px] font-medium">{entry.title}</span>
                          {navBadgeCount(entry.url) > 0 && (
                            <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white">
                              {navBadgeCount(entry.url) > 99 ? '99+' : navBadgeCount(entry.url)}
                            </span>
                          )}
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    );
                  }
                  const containsActive = entry.items.some((i) => isPathActive(i.url));
                  const open = openGroups[entry.label] ?? containsActive;
                  const visibleItems = entry.items.filter(isNavItemVisible);
                  const groupUnread = visibleItems.reduce((total, item) => total + navBadgeCount(item.url), 0);
                  const groupId = `school-nav-${entry.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
                  if (!visibleItems.length) return null;
                  if (sidebarState === 'collapsed' && !isMobile) {
                    return <SidebarMenuItem key={entry.label}>
                      <DropdownMenu>
                        <DropdownMenuTrigger nativeButton render={<SidebarMenuButton className="school-nav-row" isActive={containsActive} aria-label={entry.label} tooltip={entry.label} />}>
                          <entry.icon className="size-4" />
                          <span>{entry.label}</span>
                          {groupUnread > 0 && <span className="school-nav-unread-dot" aria-label={`${groupUnread} unread`} />}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent side="right" align="start" sideOffset={12} className="school-nav-flyout">
                          <DropdownMenuGroup><DropdownMenuLabel>{entry.label}</DropdownMenuLabel>
                            {visibleItems.map(item => <DropdownMenuItem key={item.url + item.title} render={<Link to={item.url} aria-current={isPathActive(item.url) ? 'page' : undefined} />}>
                              <item.icon className="size-4" /><span>{item.title}</span>
                              {navBadgeCount(item.url) > 0 && <span className="ml-auto text-xs">{navBadgeCount(item.url)}</span>}
                            </DropdownMenuItem>)}
                          </DropdownMenuGroup>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </SidebarMenuItem>;
                  }
                  return (
                    <SidebarMenuItem key={entry.label}>
                      <SidebarMenuButton
                        onClick={() => toggleGroup(entry.label, containsActive)}
                        data-section-active={containsActive}
                        className="school-nav-row school-nav-group"
                        aria-controls={open ? groupId : undefined}
                        aria-expanded={open}
                      >
                        <entry.icon className="size-4 opacity-75" />
                        <span className="text-[13px] font-medium">{entry.label}</span>
                        {groupUnread > 0 && <span className="school-nav-count">{groupUnread > 99 ? '99+' : groupUnread}</span>}
                        <ChevronDown className={`ml-auto h-4 w-4 opacity-60 transition-transform duration-200 ${open ? '' : '-rotate-90'}`} />
                      </SidebarMenuButton>
                      {open && (
                        <SidebarMenuSub id={groupId} className="school-nav-children mx-0 ml-5 border-white/15 pl-2.5 pr-0">
                          {entry.items.filter(isNavItemVisible).map((item) => (
                            <SidebarMenuSubItem key={item.url + item.title}>
                              <SidebarMenuSubButton
                                render={<Link to={item.url} onClick={closeOnMobile} />}
                                isActive={isPathActive(item.url)}
                                aria-current={isPathActive(item.url) ? "page" : undefined}
                                className="school-nav-child"
                              >
                                <item.icon className="h-3.5 w-3.5" />
                                <span className="text-[13px] font-medium">{item.title}</span>
                                {navBadgeCount(item.url) > 0 && (
                                  <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white">
                                    {navBadgeCount(item.url) > 99 ? '99+' : navBadgeCount(item.url)}
                                  </span>
                                )}
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      )}
                    </SidebarMenuItem>
                  );
                  })();
                  return <Fragment key={isNavGroup(entry) ? entry.label : entry.title}>
                    {showSection && <li role="presentation" className="school-nav-section">{entry.section}</li>}
                    {node}
                  </Fragment>;
                })
              ) : (
                // ── Flat navigation (other staff roles, or icon-collapsed sidebar) ──
                (groupedNav
                  ? groupedNav.flatMap((e) => (isNavGroup(e) ? e.items.filter(isNavItemVisible) : [e]))
                  : filteredNavItems
                ).map((item) => (
                  <SidebarMenuItem key={item.url + item.title}>
                    <SidebarMenuButton
                      render={<Link to={item.url} onClick={closeOnMobile} />}
                      isActive={isPathActive(item.url)}
                                aria-current={isPathActive(item.url) ? "page" : undefined}
                      tooltip={item.title}
                      className="school-nav-row"
                    >
                      <item.icon className="size-4 opacity-75" />
                      <span className="text-[13px] font-medium">{item.title}</span>
                      {navBadgeCount(item.url) > 0 && (
                        <span className="ml-auto grid h-5 min-w-5 place-items-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white group-data-[collapsible=icon]:hidden">
                          {navBadgeCount(item.url) > 99 ? '99+' : navBadgeCount(item.url)}
                        </span>
                      )}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))
              )}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="school-sidebar-footer border-t border-white/15 p-3 group-data-[collapsible=icon]:p-2">
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="h-12 w-full justify-start gap-3 rounded-sm border border-transparent px-2 transition-colors duration-150 hover:border-white/15 hover:bg-white/8 group-data-[collapsible=icon]:h-9 group-data-[collapsible=icon]:w-9 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:px-0" aria-label="Open user menu" />} nativeButton={true}>
              <Avatar className="h-9 w-9 shrink-0 rounded-full border border-white/20 bg-white/15 group-data-[collapsible=icon]:h-7 group-data-[collapsible=icon]:w-7">
                <AvatarImage src={user?.profilePhotoUrl || undefined} />
                <AvatarFallback className="bg-white/15 text-white">
                  {user?.name?.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'U'}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col gap-0.5 text-left leading-none group-data-[collapsible=icon]:hidden">
                <span className="text-sm font-semibold text-white truncate">{user?.name || 'User'}</span>
                <span className="text-xs text-white/55 truncate">{user?.role || 'Guest'}</span>
              </div>
              <ChevronsUpDown className="ml-auto size-4 text-white/50 group-data-[collapsible=icon]:hidden" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-56 max-w-[calc(100vw-2rem)]"
            align={isMobile ? "start" : "end"}
            side={isMobile ? "top" : "right"}
            sideOffset={isMobile ? 8 : 10}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>My Account</DropdownMenuLabel>
              <div className="px-2 py-3">
                <ProfilePhotoUploader
                  currentUrl={user?.profilePhotoUrl}
                  fallbackText={user?.name?.split(' ').map(w => w[0]).join('') || 'U'}
                  targetType="user"
                  imageClassName="h-16 w-16 rounded-full"
                  buttonLabel="Change Picture"
                  onUploaded={() => window.location.reload()}
                />
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<Link to="/profile" onClick={closeOnMobile} className="w-full flex items-center" />}>
                <User className="mr-2 h-4 w-4" />
                My Profile
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {!(user?.role === 'STUDENT' && isMrlcKiosk()) && <DropdownMenuItem
              id="logout-btn"
              className="text-destructive focus:text-destructive focus:bg-destructive/10 cursor-pointer"
              onClick={handleLogout}
              aria-label="Log out of application"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Log out
            </DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
