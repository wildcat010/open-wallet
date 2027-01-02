import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./wallet-open/wallet-open').then((module) => module.WalletOpen),
  },
  {
    path: 'wallet',
    loadComponent: () => import('./wallet-open/wallet-open').then((module) => module.WalletOpen),
  },
];
