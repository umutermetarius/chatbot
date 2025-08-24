import { render, screen } from '@testing-library/react';
import App from './App';

test('renders learn react link', () => {
  render(<App />);
  // File removed: no longer needed
  expect(linkElement).toBeInTheDocument();
});
