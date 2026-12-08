import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WalletEngine } from './wallet-engine';

describe('WalletEngine', () => {
  let component: WalletEngine;
  let fixture: ComponentFixture<WalletEngine>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [WalletEngine],
    }).compileComponents();

    fixture = TestBed.createComponent(WalletEngine);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
