import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./home/home').then((module) => module.Home),
  },
  {
    path: 'wallet',
    loadComponent: () => import('./wallet-open/wallet-open').then((module) => module.WalletOpen),
  },
];
