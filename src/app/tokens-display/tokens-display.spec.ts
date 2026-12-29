import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { TokensDisplay } from './tokens-display';

describe('TokensDisplay', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TokensDisplay],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('loads Bitcoin and Ethereum balances independently when the addresses change', () => {
    const fixture = TestBed.createComponent(TokensDisplay);
    const http = TestBed.inject(HttpTestingController);

    fixture.componentRef.setInput('btcAddress', 'tb1qtest');
    fixture.componentRef.setInput('ethAddress', '0x1234');
    fixture.detectChanges();

    const bitcoinRequest = http.expectOne(
      'https://mempool.space/testnet4/api/address/tb1qtest',
    );
    expect(bitcoinRequest.request.method).toBe('GET');

    const ethereumRequest = http.expectOne('https://ethereum-sepolia-rpc.publicnode.com');
    expect(ethereumRequest.request.method).toBe('POST');
    expect(ethereumRequest.request.body).toEqual({
      jsonrpc: '2.0',
      method: 'eth_getBalance',
      params: ['0x1234', 'latest'],
      id: 1,
    });

    ethereumRequest.flush({ jsonrpc: '2.0', id: 1, result: '0xde0b6b3a7640000' });
    expect(fixture.componentInstance.ethBalance()).toBe('1');

    bitcoinRequest.flush({
      chain_stats: {
        funded_txo_sum: 150_000_000,
        spent_txo_sum: 30_000_000,
      },
      mempool_stats: {
        funded_txo_sum: 3_456_789,
        spent_txo_sum: 0,
      },
    });

    expect(fixture.componentInstance.btcBalance()).toBe('1.23456789');
    expect(fixture.componentInstance.ethBalance()).toBe('1');
  });
});
