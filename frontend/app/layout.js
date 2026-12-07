import './globals.css';
import Providers from './providers';

export const metadata = {
  title: 'NeuroStack AI | Keep your PC fast',
  description: 'Ask in plain words to clean temp files, find duplicates and speed up your Windows PC.',
  icons: { icon: '/icon.svg' },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="bg-bg text-slate-100 font-sans antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
