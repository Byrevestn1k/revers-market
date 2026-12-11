import { resources } from './resources';
import { Layout, Menu, Sidebar, usePermissions, type LayoutProps, type SidebarProps } from 'react-admin';
import { useEffect, useState } from 'react';
import { adminRequest } from './api';
// Remove the temporary drawer from MUI's modal manager as soon as it closes.
// Waiting for its slide transition can race the switch to a permanent drawer
// during resize and leave the application root hidden from assistive technology.
function AdminSidebar(props: SidebarProps) {
  return <Sidebar {...props} ModalProps={{ closeAfterTransition: false }} />;
}
function AdminMenu() {
  const { permissions } = usePermissions<string[]>();
  const [count,setCount] = useState<number | null>(null);
  useEffect(() => { if (!permissions?.includes('feedback.read')) return; const load = () => { void adminRequest<{newCount:number}>('/api/admin/feedback').then(value => setCount(value.newCount)).catch(() => setCount(null)); }; load(); window.addEventListener('feedback:changed',load); return () => window.removeEventListener('feedback:changed',load); }, [permissions]);
  return <Menu><Menu.DashboardItem />{resources.filter(r => permissions?.includes(r.permission)).map(r => <Menu.ResourceItem key={r.name} name={r.name} />)}{permissions?.includes('content.read') && <><Menu.Item to="/information" primaryText="Інформаційні сторінки" /><Menu.Item to="/footer" primaryText="Керування футером" /></>}{permissions?.includes('feedback.read') && <Menu.Item to="/feedback" primaryText={`Звернення користувачів${count === null ? '' : ` (${count})`}`} />}{permissions?.includes('roles.read') && <Menu.Item to="/roles" primaryText="Ролі й дозволи" />}<Menu.Item to="/" primaryText="Повернутися до сайту" onClick={(e: React.MouseEvent) => { e.preventDefault(); window.location.assign('/'); }} /></Menu>;
}
export function AdminLayout(props: LayoutProps) {
  return <Layout {...props} menu={AdminMenu} sidebar={AdminSidebar} sx={{ minWidth: 0, maxWidth: '100vw', '& .RaLayout-contentWithSidebar': { minWidth: 0 }, '& .list-page, & .RaList-main': { minWidth: 0, width: '100%', maxWidth: '100%' }, '& .RaLayout-content': { minWidth: 0, px: { xs: 1, sm: 3 } }, '& .RaList-content': { minWidth: 0, maxWidth: '100%', overflowX: 'auto' }, '& .RaDatagrid-tableWrapper': { maxWidth: '100%', overflowX: 'auto' }, '& .RaLayout-appFrame': { minWidth: 0 }, '& .MuiTypography-h4': { fontSize: { xs: '1.5rem', md: '2rem' } } }} />;
}
