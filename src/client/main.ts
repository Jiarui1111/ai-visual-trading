import './account/main.ts';
if (new URLSearchParams(location.search).get('mode') === 'replay') {
  await import('./replay.ts');
} else {
  await import('./observation/main.ts');
}

export {};
