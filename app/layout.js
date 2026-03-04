import './globals.css';

export const metadata = {
  title: '7Cs Team Soul',
  description: 'Real-time P2P team diagnostic platform',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
