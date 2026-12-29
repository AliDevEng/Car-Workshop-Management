import { guardPopState } from '@/lib/admin/leave-guard';

// Runs before hydration, and so before the router listens for `popstate`.
window.addEventListener('popstate', guardPopState);
