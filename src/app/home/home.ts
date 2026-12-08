import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  imports: [RouterLink],
  selector: 'app-home',
  templateUrl: '../app.html',
})
export class Home {
  protected readonly title = signal('open-wallet');
}
