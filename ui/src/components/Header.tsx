import { ConnectButton } from '@rainbow-me/rainbowkit';
import '../styles/Header.css';

export function Header() {
  return (
    <header className="header">
      <div className="header-container">
        <div className="header-content">
          <div className="header-left">
            <div className="brand-mark">Shadow NFT</div>
            <div className="brand-subtitle">Encrypted ownership on Sepolia</div>
          </div>
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
