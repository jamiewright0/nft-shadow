import { useMemo, useState } from 'react';
import { useAccount, usePublicClient, useReadContract, useReadContracts } from 'wagmi';
import { Contract, ethers } from 'ethers';
import { CONTRACT_ABI, CONTRACT_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { Header } from './Header';
import '../styles/ShadowApp.css';

type ItemRecord = {
  id: bigint;
  name: string;
  maxSupply: bigint;
  minted: bigint;
  creator: string;
  shadowOwnerSet: boolean;
};

type Feedback = {
  type: 'success' | 'error' | 'info';
  message: string;
};

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';
const ZERO_HASH = '0x0000000000000000000000000000000000000000000000000000000000000000';

const parsePositiveBigInt = (value: string) => {
  if (!/^\d+$/.test(value)) {
    return null;
  }
  const parsed = BigInt(value);
  if (parsed <= 0n) {
    return null;
  }
  return parsed;
};

const parseNonNegativeBigInt = (value: string) => {
  if (!/^\d+$/.test(value)) {
    return null;
  }
  return BigInt(value);
};

const shortenAddress = (value?: string) => {
  if (!value) {
    return '--';
  }
  return `${value.slice(0, 6)}...${value.slice(-4)}`;
};

const formatDecryptedAddress = (value: unknown) => {
  if (typeof value === 'string') {
    if (value.startsWith('0x') && value.length >= 42) {
      return ethers.getAddress(value);
    }
    if (/^\d+$/.test(value)) {
      return ethers.getAddress(ethers.toBeHex(BigInt(value), 20));
    }
  }
  if (typeof value === 'bigint') {
    return ethers.getAddress(ethers.toBeHex(value, 20));
  }
  return 'Unknown';
};

export function ShadowApp() {
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient();
  const signerPromise = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const [createName, setCreateName] = useState('');
  const [createSupply, setCreateSupply] = useState('');
  const [createFeedback, setCreateFeedback] = useState<Feedback | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  const [mintAmounts, setMintAmounts] = useState<Record<string, string>>({});
  const [mintFeedback, setMintFeedback] = useState<Record<string, Feedback | null>>({});
  const [mintingItemId, setMintingItemId] = useState<string | null>(null);

  const [ownerItemId, setOwnerItemId] = useState('');
  const [shadowOwnerAddress, setShadowOwnerAddress] = useState('');
  const [ownerFeedback, setOwnerFeedback] = useState<Feedback | null>(null);
  const [isSettingShadowOwner, setIsSettingShadowOwner] = useState(false);

  const [decryptItemId, setDecryptItemId] = useState('');
  const [decryptingItemId, setDecryptingItemId] = useState<string | null>(null);
  const [decryptedOwners, setDecryptedOwners] = useState<Record<string, string>>({});
  const [decryptFeedback, setDecryptFeedback] = useState<Feedback | null>(null);

  const isConfigured = CONTRACT_ADDRESS !== ZERO_ADDRESS;

  const { data: ownerAddress } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'owner',
    query: {
      enabled: isConfigured,
    },
  });

  const { data: totalItems, refetch: refetchTotalItems } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'totalItems',
    query: {
      enabled: isConfigured,
    },
  });

  const itemIds = useMemo(() => {
    const count = totalItems ? Number(totalItems) : 0;
    if (!Number.isFinite(count) || count <= 0) {
      return [];
    }
    return Array.from({ length: count }, (_, index) => BigInt(index));
  }, [totalItems]);

  const itemCalls = useMemo(
    () =>
      itemIds.map((itemId) => ({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'getItem',
        args: [itemId],
      })),
    [itemIds],
  );

  const { data: itemsData, refetch: refetchItems } = useReadContracts({
    contracts: itemCalls,
    query: {
      enabled: isConfigured && itemCalls.length > 0,
    },
  });

  const items = useMemo<ItemRecord[]>(() => {
    if (!itemsData) {
      return [];
    }
    return itemsData
      .map((entry, index) => {
        const result = entry?.result as [string, bigint, bigint, string, boolean] | undefined;
        if (!result) {
          return null;
        }
        return {
          id: itemIds[index],
          name: result[0],
          maxSupply: result[1],
          minted: result[2],
          creator: result[3],
          shadowOwnerSet: result[4],
        };
      })
      .filter((item): item is ItemRecord => item !== null);
  }, [itemsData, itemIds]);

  const balanceCalls = useMemo(() => {
    if (!address) {
      return [];
    }
    return itemIds.map((itemId) => ({
      address: CONTRACT_ADDRESS,
      abi: CONTRACT_ABI,
      functionName: 'balanceOf',
      args: [itemId, address],
    }));
  }, [itemIds, address]);

  const { data: balancesData, refetch: refetchBalances } = useReadContracts({
    contracts: balanceCalls,
    query: {
      enabled: isConfigured && balanceCalls.length > 0,
    },
  });

  const balances = useMemo(() => {
    const result: Record<string, bigint> = {};
    if (!balancesData) {
      return result;
    }
    balancesData.forEach((entry, index) => {
      const value = entry?.result as bigint | undefined;
      if (value !== undefined) {
        result[itemIds[index].toString()] = value;
      }
    });
    return result;
  }, [balancesData, itemIds]);

  const isOwner = useMemo(() => {
    if (!ownerAddress || !address) {
      return false;
    }
    return ownerAddress.toLowerCase() === address.toLowerCase();
  }, [ownerAddress, address]);

  const refreshAll = async () => {
    if (!isConfigured) {
      return;
    }
    const tasks: Promise<unknown>[] = [];
    tasks.push(refetchTotalItems());
    if (itemCalls.length > 0) {
      tasks.push(refetchItems());
    }
    if (balanceCalls.length > 0) {
      tasks.push(refetchBalances());
    }
    await Promise.all(tasks);
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateFeedback(null);

    if (!isConnected || !address) {
      setCreateFeedback({ type: 'error', message: 'Connect your wallet to create an item.' });
      return;
    }

    if (!isConfigured) {
      setCreateFeedback({ type: 'error', message: 'Contract address is not configured.' });
      return;
    }

    const trimmedName = createName.trim();
    const supplyValue = parsePositiveBigInt(createSupply.trim());

    if (!trimmedName) {
      setCreateFeedback({ type: 'error', message: 'Enter a name for the NFT.' });
      return;
    }

    if (!supplyValue) {
      setCreateFeedback({ type: 'error', message: 'Supply must be a positive number.' });
      return;
    }

    if (!signerPromise) {
      setCreateFeedback({ type: 'error', message: 'Signer is not available.' });
      return;
    }

    setIsCreating(true);
    try {
      const signer = await signerPromise;
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.createItem(trimmedName, supplyValue);
      await tx.wait();

      setCreateName('');
      setCreateSupply('');
      setCreateFeedback({ type: 'success', message: 'Item created and ready to mint.' });
      await refreshAll();
    } catch (error) {
      console.error('Create item failed', error);
      setCreateFeedback({ type: 'error', message: 'Failed to create the item.' });
    } finally {
      setIsCreating(false);
    }
  };

  const handleMint = async (item: ItemRecord) => {
    setMintFeedback((prev) => ({ ...prev, [item.id.toString()]: null }));

    if (!isConnected || !address) {
      setMintFeedback((prev) => ({
        ...prev,
        [item.id.toString()]: { type: 'error', message: 'Connect your wallet to mint.' },
      }));
      return;
    }

    if (!isConfigured) {
      setMintFeedback((prev) => ({
        ...prev,
        [item.id.toString()]: { type: 'error', message: 'Contract address is not configured.' },
      }));
      return;
    }

    const amountValue = parsePositiveBigInt((mintAmounts[item.id.toString()] ?? '1').trim());
    if (!amountValue) {
      setMintFeedback((prev) => ({
        ...prev,
        [item.id.toString()]: { type: 'error', message: 'Enter a valid mint amount.' },
      }));
      return;
    }

    if (item.minted + amountValue > item.maxSupply) {
      setMintFeedback((prev) => ({
        ...prev,
        [item.id.toString()]: { type: 'error', message: 'Amount exceeds remaining supply.' },
      }));
      return;
    }

    if (!signerPromise) {
      setMintFeedback((prev) => ({
        ...prev,
        [item.id.toString()]: { type: 'error', message: 'Signer is not available.' },
      }));
      return;
    }

    setMintingItemId(item.id.toString());
    try {
      const signer = await signerPromise;
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.mint(item.id, amountValue);
      await tx.wait();
      setMintFeedback((prev) => ({
        ...prev,
        [item.id.toString()]: { type: 'success', message: 'Mint confirmed.' },
      }));
      await refreshAll();
    } catch (error) {
      console.error('Mint failed', error);
      setMintFeedback((prev) => ({
        ...prev,
        [item.id.toString()]: { type: 'error', message: 'Mint transaction failed.' },
      }));
    } finally {
      setMintingItemId(null);
    }
  };

  const handleSetShadowOwner = async (event: React.FormEvent) => {
    event.preventDefault();
    setOwnerFeedback(null);

    if (!isOwner) {
      setOwnerFeedback({ type: 'error', message: 'Only the contract owner can set shadow owners.' });
      return;
    }

    if (!isConfigured) {
      setOwnerFeedback({ type: 'error', message: 'Contract address is not configured.' });
      return;
    }

    if (!address || !signerPromise) {
      setOwnerFeedback({ type: 'error', message: 'Signer is not available.' });
      return;
    }

    if (!instance || zamaLoading) {
      setOwnerFeedback({ type: 'error', message: 'Encryption service is not ready.' });
      return;
    }

    const itemIdValue = parseNonNegativeBigInt(ownerItemId.trim());
    if (itemIdValue === null) {
      setOwnerFeedback({ type: 'error', message: 'Enter a valid item id.' });
      return;
    }

    if (!ethers.isAddress(shadowOwnerAddress)) {
      setOwnerFeedback({ type: 'error', message: 'Enter a valid shadow owner address.' });
      return;
    }

    setIsSettingShadowOwner(true);
    try {
      const input = instance.createEncryptedInput(CONTRACT_ADDRESS, address);
      input.addAddress(shadowOwnerAddress);
      const encryptedInput = await input.encrypt();

      const signer = await signerPromise;
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.setShadowOwner(itemIdValue, encryptedInput.handles[0], encryptedInput.inputProof);
      await tx.wait();

      setOwnerFeedback({ type: 'success', message: 'Shadow owner updated.' });
      setOwnerItemId('');
      setShadowOwnerAddress('');
      await refreshAll();
    } catch (error) {
      console.error('Set shadow owner failed', error);
      setOwnerFeedback({ type: 'error', message: 'Failed to update shadow owner.' });
    } finally {
      setIsSettingShadowOwner(false);
    }
  };

  const handleDecryptShadowOwner = async (event: React.FormEvent) => {
    event.preventDefault();
    setDecryptFeedback(null);

    if (!isOwner) {
      setDecryptFeedback({ type: 'error', message: 'Only the contract owner can decrypt shadow owners.' });
      return;
    }

    if (!isConfigured) {
      setDecryptFeedback({ type: 'error', message: 'Contract address is not configured.' });
      return;
    }

    if (!address || !signerPromise || !publicClient) {
      setDecryptFeedback({ type: 'error', message: 'Signer or client is not available.' });
      return;
    }

    if (!instance || zamaLoading) {
      setDecryptFeedback({ type: 'error', message: 'Encryption service is not ready.' });
      return;
    }

    const itemIdValue = parseNonNegativeBigInt(decryptItemId.trim());
    if (itemIdValue === null) {
      setDecryptFeedback({ type: 'error', message: 'Enter a valid item id.' });
      return;
    }

    setDecryptingItemId(itemIdValue.toString());
    try {
      const encryptedHandle = await publicClient.readContract({
        address: CONTRACT_ADDRESS,
        abi: CONTRACT_ABI,
        functionName: 'getShadowOwner',
        args: [itemIdValue],
      });

      if (!encryptedHandle || encryptedHandle === ZERO_HASH) {
        setDecryptFeedback({ type: 'error', message: 'Shadow owner is not set for this item.' });
        return;
      }

      const keypair = instance.generateKeypair();
      const handleContractPairs = [
        {
          handle: encryptedHandle as string,
          contractAddress: CONTRACT_ADDRESS,
        },
      ];

      const startTimeStamp = Math.floor(Date.now() / 1000).toString();
      const durationDays = '7';
      const contractAddresses = [CONTRACT_ADDRESS];
      const eip712 = instance.createEIP712(keypair.publicKey, contractAddresses, startTimeStamp, durationDays);

      const signer = await signerPromise;
      const signature = await signer.signTypedData(
        eip712.domain,
        {
          UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification,
        },
        eip712.message,
      );

      const result = await instance.userDecrypt(
        handleContractPairs,
        keypair.privateKey,
        keypair.publicKey,
        signature.replace('0x', ''),
        contractAddresses,
        address,
        startTimeStamp,
        durationDays,
      );

      const decryptedValue = result[encryptedHandle as string];
      const formatted = formatDecryptedAddress(decryptedValue);
      setDecryptedOwners((prev) => ({ ...prev, [itemIdValue.toString()]: formatted }));
      setDecryptFeedback({ type: 'success', message: `Shadow owner: ${formatted}` });
    } catch (error) {
      console.error('Decrypt shadow owner failed', error);
      setDecryptFeedback({ type: 'error', message: 'Failed to decrypt shadow owner.' });
    } finally {
      setDecryptingItemId(null);
    }
  };

  const normalizedDecryptKey = useMemo(() => {
    const value = parseNonNegativeBigInt(decryptItemId.trim());
    return value !== null ? value.toString() : '';
  }, [decryptItemId]);

  return (
    <div className="shadow-app">
      <Header />
      <main className="shadow-main">
        <section className="hero">
          <div className="hero-card">
            <p className="hero-eyebrow">Shadow Mint</p>
            <h2 className="hero-title">Encrypted ownership, open minting.</h2>
            <p className="hero-copy">
              Create NFT items with fixed supply, let anyone mint, and keep the shadow owner encrypted on-chain.
            </p>
            <div className="hero-stats">
              <div className="hero-stat">
                <span className="stat-label">Total items</span>
                <span className="stat-value">{totalItems ? totalItems.toString() : '0'}</span>
              </div>
              <div className="hero-stat">
                <span className="stat-label">Contract owner</span>
                <span className="stat-value">{ownerAddress ? shortenAddress(ownerAddress) : '--'}</span>
              </div>
            </div>
            {!isConfigured ? (
              <p className="hero-warning">Update the contract address to load live data.</p>
            ) : null}
            {zamaError ? <p className="hero-warning">Encryption service unavailable.</p> : null}
          </div>

          <div className="create-card">
            <h3 className="section-title">Create a new item</h3>
            <p className="section-subtitle">Set the name and max supply. Anyone can mint after creation.</p>
            <form onSubmit={handleCreate} className="form-grid">
              <label className="form-field">
                <span>Name</span>
                <input
                  type="text"
                  value={createName}
                  onChange={(event) => setCreateName(event.target.value)}
                  placeholder="Nebula Drift"
                />
              </label>
              <label className="form-field">
                <span>Max supply</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="1"
                  value={createSupply}
                  onChange={(event) => setCreateSupply(event.target.value)}
                  placeholder="100"
                />
              </label>
              <button type="submit" className="primary-button" disabled={isCreating}>
                {isCreating ? 'Creating...' : 'Create item'}
              </button>
            </form>
            {createFeedback ? (
              <div className={`feedback ${createFeedback.type}`}>{createFeedback.message}</div>
            ) : null}
          </div>
        </section>

        <section className="list-section">
          <div className="section-header">
            <h3 className="section-title">All items</h3>
            <p className="section-subtitle">Browse what the community has created and mint directly.</p>
          </div>
          {items.length === 0 ? (
            <div className="empty-card">No items yet. Be the first to create one.</div>
          ) : (
            <div className="items-grid">
              {items.map((item, index) => {
                const mintedPercentRaw =
                  item.maxSupply > 0n ? Number((item.minted * 100n) / item.maxSupply) : 0;
                const mintedPercent = Math.min(100, Math.max(0, mintedPercentRaw));
                const balance = balances[item.id.toString()] ?? 0n;
                return (
                  <div className="item-card" style={{ animationDelay: `${index * 0.04}s` }} key={item.id.toString()}>
                    <div className="item-header">
                      <span className="item-id">Item #{item.id.toString()}</span>
                      <span className={`pill ${item.shadowOwnerSet ? 'pill-on' : 'pill-off'}`}>
                        {item.shadowOwnerSet ? 'Shadow set' : 'Shadow pending'}
                      </span>
                    </div>
                    <h4 className="item-name">{item.name}</h4>
                    <p className="item-meta">Creator {shortenAddress(item.creator)}</p>
                    <div className="progress">
                      <div className="progress-track">
                        <div className="progress-fill" style={{ width: `${mintedPercent}%` }} />
                      </div>
                      <div className="progress-label">
                        {item.minted.toString()} / {item.maxSupply.toString()} minted
                      </div>
                    </div>
                    <div className="mint-row">
                      <label className="mint-input">
                        <span>Amount</span>
                        <input
                          type="number"
                          min="1"
                          inputMode="numeric"
                          value={mintAmounts[item.id.toString()] ?? '1'}
                          onChange={(event) =>
                            setMintAmounts((prev) => ({ ...prev, [item.id.toString()]: event.target.value }))
                          }
                        />
                      </label>
                      <button
                        className="secondary-button"
                        onClick={() => handleMint(item)}
                        disabled={mintingItemId === item.id.toString()}
                      >
                        {mintingItemId === item.id.toString() ? 'Minting...' : 'Mint'}
                      </button>
                    </div>
                    {isConnected ? (
                      <div className="balance-row">Your balance: {balance.toString()}</div>
                    ) : (
                      <div className="balance-row muted">Connect a wallet to see your balance.</div>
                    )}
                    {mintFeedback[item.id.toString()] ? (
                      <div className={`feedback ${mintFeedback[item.id.toString()]?.type}`}>
                        {mintFeedback[item.id.toString()]?.message}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className={`owner-section ${isOwner ? '' : 'locked'}`}>
          <div className="section-header">
            <h3 className="section-title">Owner console</h3>
            <p className="section-subtitle">
              Encrypt and decrypt shadow owners for items. Only the contract owner can access this panel.
            </p>
          </div>
          {!isOwner ? (
            <div className="empty-card">Connect the owner wallet to manage shadow owners.</div>
          ) : (
            <div className="owner-grid">
              <form className="owner-card" onSubmit={handleSetShadowOwner}>
                <h4>Set shadow owner</h4>
                <label className="form-field">
                  <span>Item id</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={ownerItemId}
                    onChange={(event) => setOwnerItemId(event.target.value)}
                    placeholder="0"
                  />
                </label>
                <label className="form-field">
                  <span>Shadow owner address</span>
                  <input
                    type="text"
                    value={shadowOwnerAddress}
                    onChange={(event) => setShadowOwnerAddress(event.target.value)}
                    placeholder="0x..."
                  />
                </label>
                <button type="submit" className="primary-button" disabled={isSettingShadowOwner || zamaLoading}>
                  {isSettingShadowOwner ? 'Updating...' : 'Set shadow owner'}
                </button>
                {ownerFeedback ? <div className={`feedback ${ownerFeedback.type}`}>{ownerFeedback.message}</div> : null}
              </form>

              <form className="owner-card" onSubmit={handleDecryptShadowOwner}>
                <h4>Decrypt shadow owner</h4>
                <label className="form-field">
                  <span>Item id</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={decryptItemId}
                    onChange={(event) => setDecryptItemId(event.target.value)}
                    placeholder="0"
                  />
                </label>
                <button type="submit" className="secondary-button" disabled={decryptingItemId !== null || zamaLoading}>
                  {decryptingItemId ? 'Decrypting...' : 'Decrypt shadow owner'}
                </button>
                {normalizedDecryptKey && decryptedOwners[normalizedDecryptKey] ? (
                  <div className="owner-result">Shadow owner: {decryptedOwners[normalizedDecryptKey]}</div>
                ) : null}
                {decryptFeedback ? (
                  <div className={`feedback ${decryptFeedback.type}`}>{decryptFeedback.message}</div>
                ) : null}
              </form>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
