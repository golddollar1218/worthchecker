import React, { useState, useEffect, useCallback, useRef } from "react";
import { ethers } from "ethers";

const Purchase = ({ tokenAddress, network = "BSC" }) => {
  const [open, setOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [minBalanceFilter, setMinBalanceFilter] = useState(0);
  const [sortOrder, setSortOrder] = useState("time");
  const [whitelistText, setWhitelistText] = useState("");
  const [purchases, setPurchases] = useState([]);
  const [tokenInfo, setTokenInfo] = useState(null);
  const [pairVersion, setPairVersion] = useState(null);
  const [messageQueue, setMessageQueue] = useState([]);
  const [totalBuyVolume, setTotalBuyVolume] = useState(0);
  const [totalSellVolume, setTotalSellVolume] = useState(0);
  const [loading, setLoading] = useState(false);
  const [progressText, setProgressText] = useState("");

  const lastBlockRef = useRef(0);
  const holderDataRef = useRef({});
  const tokenDecimalsRef = useRef(18);
  const pairAddressRef = useRef(null);
  const isInitialLoadRef = useRef(false);
  const providerRef = useRef(null);
  const totalBuyVolumeRef = useRef(0);
  const totalSellVolumeRef = useRef(0);
  const isToken0Ref = useRef(false);
  const apiKeyIndexRef = useRef(0);
  
  const MORALIS_API_KEYS = useRef([
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjBmM2Q3YzllLTdjMWUtNDU1ZS1hZGU2LWJkNjI3NTUzZTAzOCIsIm9yZ0lkIjoiNDgyMDQ5IiwidXNlcklkIjoiNDk1OTI2IiwidHlwZUlkIjoiNTg5OWQ4MzgtNmEyMi00NmUxLWIyMWUtNzE2MTgzYTNmOTJhIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTA0MjMsImV4cCI6NDkxOTI3MDQyM30.2orbdRSIgFAH3Zrw1AzJcEywbgtLgWsZmR7TE6FjhOM"
  ]);

  const getNextApiKey = useCallback(() => {
    const keys = MORALIS_API_KEYS.current;
    const key = keys[apiKeyIndexRef.current];
    apiKeyIndexRef.current = (apiKeyIndexRef.current + 1) % keys.length;
    return key;
  }, []);

  const nativeToken = network === "BSC" ? "BNB" : "ETH";

  const showMessage = useCallback((text, type = 'success') => {
    const id = Date.now();
    setMessageQueue(prev => [...prev, { id, text, type }]);
    setTimeout(() => {
      setMessageQueue(prev => prev.filter(msg => msg.id !== id));
    }, 3000);
  }, []);

  const UNIFIED_STORAGE_KEY = 'crypto_whitelist_unified_v1';
  
  const [unifiedWhitelist, setUnifiedWhitelist] = useState(() => {
    try {
      const data = localStorage.getItem(UNIFIED_STORAGE_KEY);
      return data ? JSON.parse(data) : [];
    } catch (error) {
      return [];
    }
  });
  
  useEffect(() => {
    try {
      localStorage.setItem(UNIFIED_STORAGE_KEY, JSON.stringify(unifiedWhitelist));
    } catch (error) {
      console.error("Failed to save whitelist:", error);
    }
  }, [unifiedWhitelist]);

  const getProvider = useCallback(() => {
    if (providerRef.current) return providerRef.current;
    const rpcUrls = {
      BSC: "https://bsc.blockrazor.xyz",
      ETH: "https://ethereum.publicnode.com",
      BASE: "https://mainnet.base.org"
    };
    const rpcUrl = rpcUrls[network];
    providerRef.current = new ethers.JsonRpcProvider(rpcUrl);
    return providerRef.current;
  }, [network]);

  const getChainId = (networkName) => {
    const chainIds = { BSC: "0x38", ETH: "0x1", BASE: "0x2105" };
    return chainIds[networkName];
  };

  // FIXED: Proper V2/V3 detection using blockchain contract calls
  const detectPairVersion = useCallback(async (pairAddr) => {
    try {
      const provider = getProvider();
      
      const V2_ABI = [
        "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)"
      ];
      
      const V3_ABI = [
        "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"
      ];
      
      // Try V3 first
      try {
        const v3Contract = new ethers.Contract(pairAddr, V3_ABI, provider);
        await v3Contract.slot0();
        return "V3";
      } catch (e) {
        // Not V3, try V2
      }
      
      // Try V2
      try {
        const v2Contract = new ethers.Contract(pairAddr, V2_ABI, provider);
        await v2Contract.getReserves();
        return "V2";
      } catch (e) {
        // Neither V2 nor V3
      }
      
      return "Unknown";
    } catch (error) {
      console.error("Error detecting pair version:", error);
      return "Unknown";
    }
  }, [getProvider]);

  const getCurrentWhitelist = useCallback(() => {
    return unifiedWhitelist;
  }, [unifiedWhitelist]);

  const fetchWithMoralis = useCallback(async (endpoint, retries = 3) => {
    let lastError;
    for (let attempt = 0; attempt < retries; attempt++) {
      const apiKey = getNextApiKey();
      try {
        const response = await fetch(endpoint, {
          headers: { "accept": "application/json", "X-API-Key": apiKey }
        });
        if (!response.ok) {
          if (response.status === 429 && attempt < retries - 1) {
            await new Promise(resolve => setTimeout(resolve, 1000));
            continue;
          }
          throw new Error(`Moralis API error: ${response.status}`);
        }
        return await response.json();
      } catch (error) {
        lastError = error;
        if (attempt < retries - 1) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }
    }
    throw new Error(`All API retry attempts failed: ${lastError?.message || 'Unknown error'}`);
  }, [getNextApiKey]);

  const fetchPairAddress = useCallback(async (tokenAddr) => {
    const chainId = getChainId(network);
    const url = `https://deep-index.moralis.io/api/v2.2/erc20/${tokenAddr}/pairs?chain=${chainId}`;
    const data = await fetchWithMoralis(url);
    if (!data || data.length === 0) return null;
    const pairs = Array.isArray(data) ? data : data.pairs || [];
    if (pairs.length === 0) return null;
    const mainPair = pairs.find(pairData => {
      const pairTokens = pairData.pair || [];
      const token0Symbol = pairTokens[0]?.symbol?.toUpperCase();
      const token1Symbol = pairTokens[1]?.symbol?.toUpperCase();
      return token0Symbol === 'WBNB' || token0Symbol === 'WETH' ||
             token1Symbol === 'WBNB' || token1Symbol === 'WETH';
    }) || pairs[0];
    return mainPair.pair_address || mainPair.pairAddress;
  }, [network, fetchWithMoralis]);

  const fetchTokenMetadata = useCallback(async (tokenAddr) => {
    const chainId = getChainId(network);
    const url = `https://deep-index.moralis.io/api/v2.2/erc20/metadata?chain=${chainId}&addresses%5B0%5D=${tokenAddr}`;
    const data = await fetchWithMoralis(url);
    if (data && data.length > 0) {
      const token = data[0];
      return { name: token.name || "Unknown", symbol: token.symbol || "???", decimals: parseInt(token.decimals) || 18 };
    }
    return null;
  }, [network, fetchWithMoralis]);

  const fetchTokenPrice = useCallback(async (tokenAddr) => {
    try {
      const chainId = getChainId(network);
      const url = `https://deep-index.moralis.io/api/v2.2/erc20/${tokenAddr}/price?chain=${chainId}`;
      const data = await fetchWithMoralis(url);
      return data.nativePrice?.value ? parseFloat(data.nativePrice.value) / 1e18 : 0;
    } catch (error) {
      return 0;
    }
  }, [network, fetchWithMoralis]);

  const fetchCurrentBlock = useCallback(async () => {
    try {
      const provider = getProvider();
      return await provider.getBlockNumber();
    } catch (error) {
      console.error("Error fetching current block:", error);
      return 0;
    }
  }, [getProvider]);

  // FIXED: Use Moralis Token Swaps API endpoint
  const fetchSwapEventsFromMoralis = useCallback(async (pairAddr, tokenAddr, fromBlock, toBlock) => {
    const chainId = getChainId(network);
    // Moralis Token Swaps endpoint - fetch swaps for the token address
    const url = `https://deep-index.moralis.io/api/v2.2/erc20/${tokenAddr}/swaps?chain=${chainId}&from_block=${fromBlock}&to_block=${toBlock}&limit=100`;
    
    let allSwaps = [];
    let cursor = null;
    let hasMore = true;
    let pageCount = 0;
    const maxPages = 20;
    
    while (hasMore && pageCount < maxPages) {
      try {
        let fetchUrl = url;
        if (cursor) {
          fetchUrl += `&cursor=${cursor}`;
        }
        
        const data = await fetchWithMoralis(fetchUrl);
        const swaps = data.result || [];
        
        // Filter swaps to only include those from the specific pair
        const pairSwaps = swaps.filter(swap => 
          swap.pairAddress?.toLowerCase() === pairAddr.toLowerCase()
        );
        
        allSwaps = allSwaps.concat(pairSwaps);
        
        cursor = data.cursor;
        hasMore = !!cursor;
        pageCount++;
        
        if (!hasMore) break;
        
        await new Promise(resolve => setTimeout(resolve, 200));
      } catch (error) {
        console.error("Error fetching swaps:", error);
        break;
      }
    }
    
    return allSwaps;
  }, [network, fetchWithMoralis]);

  // Get token0 from pair contract
  const getToken0FromPair = useCallback(async (pairAddr) => {
    try {
      const provider = getProvider();
      const PAIR_ABI = ["function token0() view returns (address)"];
      const pairContract = new ethers.Contract(pairAddr, PAIR_ABI, provider);
      const token0 = await pairContract.token0();
      return token0.toLowerCase();
    } catch (error) {
      console.error("Error getting token0:", error);
      return null;
    }
  }, [getProvider]);

  // FIXED: Process swap events from Moralis Swaps API
  const processSwapEventsFromAPI = useCallback(async (swapEvents, pairAddr, tokenAddr, decimals, whitelist) => {
    const whitelistSet = new Set(whitelist.map(addr => addr.toLowerCase()));
    const holders = {};
    let buyVol = 0;
    let sellVol = 0;
    
    for (const swap of swapEvents) {
      try {
        // Get trader address from the swap
        const trader = swap.walletAddress?.toLowerCase();
        if (!trader || whitelistSet.has(trader)) continue;
        
        // Moralis provides transaction type: "buy" or "sell"
        const isBuy = swap.transactionType === "buy";
        
        // Get token and native amounts
        // tokenAmount is in the swap object
        const tokenAmountStr = swap.tokenAmount || "0";
        const nativeAmountStr = swap.nativeAmount || "0";
        
        // Parse amounts - Moralis returns them as strings
        const tokenAmount = parseFloat(tokenAmountStr);
        const nativeAmount = parseFloat(nativeAmountStr);
        
        if (!holders[trader]) {
          holders[trader] = {
            address: trader,
            tokenBalance: 0,
            totalBuyWorth: 0,
            totalSellWorth: 0,
            buyCount: 0,
            sellCount: 0,
            lastUpdate: swap.blockTimestamp ? new Date(swap.blockTimestamp).getTime() : Date.now()
          };
        }
        
        if (isBuy) {
          holders[trader].tokenBalance += tokenAmount;
          holders[trader].totalBuyWorth += nativeAmount;
          holders[trader].buyCount += 1;
          buyVol += nativeAmount;
        } else {
          holders[trader].tokenBalance -= tokenAmount;
          holders[trader].totalSellWorth += nativeAmount;
          holders[trader].sellCount += 1;
          sellVol += nativeAmount;
        }
        
        holders[trader].lastUpdate = swap.blockTimestamp ? new Date(swap.blockTimestamp).getTime() : Date.now();
      } catch (error) {
        console.error("Error processing swap event:", error);
        continue;
      }
    }
    
    return { holders, buyVol, sellVol };
  }, []);

  const checkApprovals = useCallback(async (holderAddresses, tokenAddr, pairAddr) => {
    const provider = getProvider();
    const ERC20_ABI = ["function allowance(address owner, address spender) view returns (uint256)"];
    const tokenContract = new ethers.Contract(tokenAddr, ERC20_ABI, provider);
    
    const routerAddresses = {
      BSC: [
        "0x10ED43C718714eb63d5aA57B78B54704E256024E",
        "0x13f4EA83D0bd40E75C8222255bc855a974568Dd4",
      ],
      ETH: [
        "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D",
        "0xE592427A0AEce92De3Edee1F18E0157C05861564",
      ],
      BASE: [
        "0x4752ba5dbc23f44d87826276bf6fd6b1c372ad24",
        "0x2626664c2603336E57B271c5C0b26F421741e481",
      ]
    };
    
    const spendersToCheck = [pairAddr, ...(routerAddresses[network] || [])];
    
    const approvalChecks = await Promise.all(
      holderAddresses.map(async (address) => {
        try {
          const allowanceChecks = await Promise.all(
            spendersToCheck.map(spender => 
              tokenContract.allowance(address, spender).catch(() => 0n)
            )
          );
          
          const hasApproval = allowanceChecks.some(allowance => {
            try {
              return allowance > ethers.parseUnits("1000", tokenDecimalsRef.current);
            } catch {
              return allowance > 1000000000000000000n;
            }
          });
          
          return { address, hasApproval };
        } catch (error) {
          return { address, hasApproval: false };
        }
      })
    );
    
    const approvalMap = {};
    approvalChecks.forEach(({ address, hasApproval }) => {
      approvalMap[address.toLowerCase()] = hasApproval;
    });
    
    return approvalMap;
  }, [getProvider, network]);

  const convertHoldersToPurchases = useCallback(async (holders, currentPrice, decimals, whitelist = [], tokenAddr = null, pairAddr = null) => {
    const whitelistSet = new Set(whitelist.map(addr => addr.toLowerCase()));
    const purchaseList = Object.values(holders)
      .filter(h => h.tokenBalance > 0.0001 && !whitelistSet.has(h.address.toLowerCase()))
      .map((h, idx) => {
        const tokenBalanceFormatted = h.tokenBalance / Math.pow(10, decimals);
        const currentWorth = tokenBalanceFormatted * currentPrice;
        const profitWorth = h.totalBuyWorth - h.totalSellWorth;
        return {
          id: idx + 1,
          address: h.address,
          balance: tokenBalanceFormatted,
          profitWorth: profitWorth,
          currentWorth,
          buyCount: h.buyCount,
          sellCount: h.sellCount,
          lastUpdate: h.lastUpdate || Date.now(),
          hasApproval: false
        };
      })
      .sort((a, b) => b.lastUpdate - a.lastUpdate);
    
    if (tokenAddr && pairAddr && purchaseList.length > 0) {
      const holderAddresses = purchaseList.map(p => p.address);
      const approvalMap = await checkApprovals(holderAddresses, tokenAddr, pairAddr);
      
      purchaseList.forEach(purchase => {
        purchase.hasApproval = approvalMap[purchase.address.toLowerCase()] || false;
      });
    }
    
    return purchaseList;
  }, [checkApprovals]);

  const loadData = useCallback(async () => {
    if (!tokenAddress || tokenAddress.length !== 42) {
      showMessage("Invalid token address", "error");
      return;
    }
    setLoading(true);
    setProgressText("Starting...");
    isInitialLoadRef.current = false;
    try {
      setProgressText("Fetching token info...");
      const metadata = await fetchTokenMetadata(tokenAddress);
      if (!metadata) throw new Error("Token not found");
      setTokenInfo(metadata);
      tokenDecimalsRef.current = metadata.decimals;
      
      setProgressText("Finding pair...");
      const pairAddr = await fetchPairAddress(tokenAddress);
      if (!pairAddr) throw new Error("No trading pair found");
      pairAddressRef.current = pairAddr;
      
      setProgressText("Detecting pair version...");
      const version = await detectPairVersion(pairAddr);
      setPairVersion(version);
      
      setProgressText("Getting current block...");
      const currentBlock = await fetchCurrentBlock();
      lastBlockRef.current = currentBlock;
      
      setProgressText("Fetching price...");
      const price = await fetchTokenPrice(tokenAddress);
      
      setProgressText("Fetching swap events...");
      const startBlock = Math.max(0, currentBlock - 50000);
      const swapEvents = await fetchSwapEventsFromMoralis(pairAddr, tokenAddress, startBlock, currentBlock);
      
      setProgressText("Processing transactions...");
      const currentWhitelist = getCurrentWhitelist();
      const { holders, buyVol, sellVol } = await processSwapEventsFromAPI(swapEvents, pairAddr, tokenAddress, metadata.decimals, currentWhitelist);
      
      holderDataRef.current = holders;
      totalBuyVolumeRef.current = buyVol;
      totalSellVolumeRef.current = sellVol;
      setTotalBuyVolume(buyVol);
      setTotalSellVolume(sellVol);
      
      const purchaseList = await convertHoldersToPurchases(holders, price, metadata.decimals, currentWhitelist, tokenAddress, pairAddr);
      setPurchases(purchaseList);
      setProgressText("Complete!");
      showMessage(`✅ Loaded ${purchaseList.length} holders`, "success");
      isInitialLoadRef.current = true;
      setTimeout(() => {
        setProgressText("");
      }, 2000);
    } catch (error) {
      showMessage(`❌ ${error.message}`, "error");
      isInitialLoadRef.current = false;
    } finally {
      setLoading(false);
    }
  }, [tokenAddress, showMessage, fetchTokenMetadata, fetchPairAddress, fetchTokenPrice, fetchCurrentBlock, fetchSwapEventsFromMoralis, processSwapEventsFromAPI, convertHoldersToPurchases, getCurrentWhitelist, detectPairVersion]);

  const autoRefreshData = useCallback(async () => {
    if (!isInitialLoadRef.current || !tokenAddress || !pairAddressRef.current) return;
    try {
      const currentBlock = await fetchCurrentBlock();
      if (currentBlock <= lastBlockRef.current) {
        const price = await fetchTokenPrice(tokenAddress);
        const whitelist = getCurrentWhitelist();
        const updatedList = await convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist, tokenAddress, pairAddressRef.current);
        setPurchases(updatedList);
        return;
      }
      
      const price = await fetchTokenPrice(tokenAddress);
      const newSwaps = await fetchSwapEventsFromMoralis(pairAddressRef.current, tokenAddress, lastBlockRef.current + 1, currentBlock);
      
      if (newSwaps.length === 0) {
        lastBlockRef.current = currentBlock;
        const whitelist = getCurrentWhitelist();
        const updatedList = await convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist, tokenAddress, pairAddressRef.current);
        setPurchases(updatedList);
        return;
      }
      
      const whitelist = getCurrentWhitelist();
      const { holders: newHolders, buyVol, sellVol } = await processSwapEventsFromAPI(newSwaps, pairAddressRef.current, tokenAddress, tokenDecimalsRef.current, whitelist);
      
      Object.keys(newHolders).forEach(addr => {
        if (!holderDataRef.current[addr]) {
          holderDataRef.current[addr] = newHolders[addr];
        } else {
          holderDataRef.current[addr].tokenBalance += newHolders[addr].tokenBalance;
          holderDataRef.current[addr].totalBuyWorth += newHolders[addr].totalBuyWorth;
          holderDataRef.current[addr].totalSellWorth += newHolders[addr].totalSellWorth;
          holderDataRef.current[addr].buyCount += newHolders[addr].buyCount;
          holderDataRef.current[addr].sellCount += newHolders[addr].sellCount;
          holderDataRef.current[addr].lastUpdate = newHolders[addr].lastUpdate;
        }
      });
      
      totalBuyVolumeRef.current += buyVol;
      totalSellVolumeRef.current += sellVol;
      setTotalBuyVolume(totalBuyVolumeRef.current);
      setTotalSellVolume(totalSellVolumeRef.current);
      
      const updatedList = await convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist, tokenAddress, pairAddressRef.current);
      const previousAddresses = new Set(purchases.map(p => p.address));
      updatedList.forEach(purchase => {
        if (!previousAddresses.has(purchase.address)) {
          purchase.isNew = true;
          setTimeout(() => {
            setPurchases(prev => prev.map(p => p.address === purchase.address ? { ...p, isNew: false } : p));
          }, 10000);
        }
      });
      setPurchases(updatedList);
      lastBlockRef.current = currentBlock;
      const newHoldersCount = updatedList.filter(p => p.isNew).length;
      if (newHoldersCount > 0) {
        showMessage(`✨ ${newHoldersCount} new holder(s) detected!`, "success");
      }
    } catch (error) {
      console.error('[Auto-refresh] Error:', error);
    }
  }, [tokenAddress, fetchCurrentBlock, fetchTokenPrice, getCurrentWhitelist, convertHoldersToPurchases, fetchSwapEventsFromMoralis, processSwapEventsFromAPI, purchases, showMessage]);

  useEffect(() => {
    if (tokenAddress) loadData();
  }, [tokenAddress, network, loadData]);

  useEffect(() => {
    if (!isInitialLoadRef.current || !tokenAddress) return;
    const interval = setInterval(() => autoRefreshData(), 10000);
    return () => clearInterval(interval);
  }, [tokenAddress, autoRefreshData]);

  const handleOk = () => {
    const addresses = whitelistText.split(/[\n,\s]+/).map((addr) => addr.trim().toLowerCase()).filter((addr) => addr.length === 42 && addr.startsWith("0x"));
    if (addresses.length === 0) {
      showMessage("No valid addresses", "warning");
      return;
    }
    setUnifiedWhitelist(prev => [...new Set([...prev, ...addresses])]);
    setOpen(false);
    setWhitelistText("");
    showMessage(`✅ Added ${addresses.length} to unified whitelist`, "success");
    if (tokenAddress) setTimeout(() => loadData(), 100);
  };

  const clearWhitelist = () => {
    setUnifiedWhitelist([]);
    setClearModalOpen(false);
    showMessage("Unified whitelist cleared", "success");
    if (tokenAddress) setTimeout(() => loadData(), 100);
  };

  const formatNumber = (num) => {
    if (!num) return "0.0000";
    return new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(num);
  };

  const getWorthColor = (worth) => {
    if (worth >= 1.0) return 'text-blue-400';
    if (worth >= 0.5 && worth <= 0.9) return 'text-green-400';
    if (worth >= 0.1 && worth <= 0.4) return 'text-red-400';
    return 'text-white';
  };

  const sortPurchases = (purchaseList) => {
    const sorted = [...purchaseList];
    switch (sortOrder) {
      case "balance":
        return sorted.sort((a, b) => b.balance - a.balance);
      case "profitWorth":
        return sorted.sort((a, b) => b.profitWorth - a.profitWorth);
      case "currentWorth":
        return sorted.sort((a, b) => b.currentWorth - a.currentWorth);
      case "time":
      default:
        return sorted.sort((a, b) => b.lastUpdate - a.lastUpdate);
    }
  };

  const calculateIncome = () => totalBuyVolume - totalSellVolume;

  return (
    <div className="py-4 px-6 rounded-sm shadow-sm bg-gray-900 my-8">
      <style>{`@keyframes slideInFromTop { 0% { transform: translateY(-20px); opacity: 0; } 100% { transform: translateY(0); opacity: 1; } }`}</style>
      <div className="fixed top-4 right-4 z-50 space-y-2">
        {messageQueue.map(msg => (
          <div key={msg.id} className={`px-4 py-3 rounded-lg shadow-lg ${msg.type === 'success' ? 'bg-green-500' : msg.type === 'error' ? 'bg-red-500' : msg.type === 'info' ? 'bg-blue-500' : 'bg-yellow-500'} text-white`}>{msg.text}</div>
        ))}
      </div>
      <div className="flex items-center justify-between flex-wrap my-4">
        {tokenInfo && (
          <p className="text-gray-400 text-2xl mt-2 mx-2">
            {tokenInfo.name} ({tokenInfo.symbol}){pairVersion && pairVersion !== "Unknown" && <span className="text-blue-400 ml-2">({pairVersion})</span>}
          </p>
        )}
        <div className="text-right">
          <label className="text-gray-400 text-sm block">Income ({nativeToken})</label>
          <span className={`text-2xl font-mono font-bold ${calculateIncome() >= 0 ? 'text-green-400' : 'text-red-400'}`}>
            {loading ? (
              <div className="flex flex-col items-end">
                <span className="text-yellow-400 text-sm">{progressText}</span>
              </div>
            ) : (
              `${calculateIncome() >= 0 ? '+' : ''}${formatNumber(calculateIncome())}`
            )}
          </span>
        </div>
        <div className="flex gap-2">
          <button className="px-4 py-2 bg-purple-500 hover:brightness-95 transition-all rounded-lg text-white font-semibold" onClick={() => setSettingsModalOpen(true)}>Settings</button>
          <button className="px-4 py-2 bg-green-500 hover:brightness-95 transition-all rounded-lg text-white font-semibold" onClick={() => setOpen(true)}>Whitelist</button>
          <button onClick={() => setClearModalOpen(true)} className="px-3 py-2 bg-red-500 hover:brightness-95 transition-all rounded-lg text-white font-semibold text-sm">Clear</button>
        </div>
      </div>
      <div className="bg-gray-800 rounded-lg overflow-x-auto">
        <table className="table-auto w-full">
          <thead>
            <tr className="border-b border-gray-700 bg-gray-850">
              <th className="text-center text-white py-4 px-4">No</th>
              <th className="text-center text-white px-4">Address</th>
              <th className="text-center text-white px-4">Balance ({tokenInfo?.symbol || "Token"})</th>
              <th className="text-center text-white px-4">Profit Worth ({nativeToken})</th>
              <th className="text-center text-white px-4">Current Worth ({nativeToken})</th>
              <th className="text-center text-white px-2">Approve</th>
            </tr>
          </thead>
          <tbody>
            {purchases.length === 0 ? (
              <tr>
                <td colSpan="6" className="text-center text-gray-400 py-8">
                  {loading ? (
                    <div className="flex flex-col items-center justify-center gap-2">
                      <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white"></div>
                      <span>{progressText || 'Loading...'}</span>
                    </div>
                  ) : "Enter a token address to load buy data"}
                </td>
              </tr>
            ) : (
              sortPurchases(purchases)
                .filter(purchase => purchase.balance >= minBalanceFilter)
                .map((purchase, index) => (
                <tr key={purchase.id} className={`border-b border-gray-700 hover:bg-gray-850 transition-all ${purchase.isNew ? "bg-green-900 bg-opacity-30" : ""}`} style={{ animation: purchase.isNew ? 'slideInFromTop 0.5s ease-out' : 'none' }}>
                  <td className="text-center text-white py-4 px-4">{index + 1}</td>
                  <td className="text-center text-white font-mono text-sm px-4">
                    <div className="flex flex-col">
                      <a href={`https://${network === "BSC" ? "bscscan.com" : network === "ETH" ? "etherscan.io" : "basescan.org"}/address/${purchase.address}`} target="_blank" rel="noopener noreferrer" className="hover:text-blue-400 transition-colors">
                        {purchase.address.slice(0, 6)}...{purchase.address.slice(-4)}
                        {purchase.isNew && <span className="ml-2 text-green-400 text-xs font-bold">NEW</span>}
                      </a>
                      <span className="text-gray-400 text-xs mt-1">(Buy:{purchase.buyCount}, Sell:{purchase.sellCount})</span>
                    </div>
                  </td>
                  <td className="text-center text-white px-4">{formatNumber(purchase.balance)}</td>
                  <td className="text-center text-white font-semibold px-4">{formatNumber(purchase.profitWorth)}</td>
                  <td className={`text-center font-semibold px-4 ${getWorthColor(purchase.currentWorth)}`}>{formatNumber(purchase.currentWorth)}</td>
                  <td className="text-center px-2">
                    {purchase.hasApproval && <span className="text-green-400 text-xl">✓</span>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {open && (
        <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-60 z-50">
          <div className="bg-gray-800 text-white rounded-2xl shadow-lg w-full max-w-md p-6">
            <h2 className="text-2xl font-semibold mb-4 text-center">Add Whitelist</h2>
            <textarea rows={4} placeholder="Enter wallet addresses (separated by commas, spaces, or new lines)..." className="border rounded-xl py-2 px-2.5 text-sm bg-gray-700 placeholder:text-gray-500 border-gray-600 w-full outline-none mt-2 h-60 text-white" value={whitelistText} onChange={(e) => setWhitelistText(e.target.value)} />
            <div className="text-xs text-gray-400 mt-3">💾 Unified whitelist (all chains): {unifiedWhitelist.length} address(es)</div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => { setOpen(false); setWhitelistText(""); }} className="px-4 py-2 bg-gray-600 text-white hover:bg-gray-500 rounded">Cancel</button>
              <button onClick={handleOk} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded">OK</button>
            </div>
          </div>
        </div>
      )}
      {clearModalOpen && (
        <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-60 z-50">
          <div className="bg-gray-800 text-white rounded-2xl shadow-lg w-full max-w-md p-6">
            <h2 className="text-2xl font-semibold mb-4 text-center">Clear Whitelist</h2>
            <div className="text-xs text-gray-400 mt-3">💾 Unified whitelist (all chains): {unifiedWhitelist.length} address(es)</div>
            <div className="text-sm text-yellow-400 mt-4 p-3 bg-yellow-900 bg-opacity-20 rounded-lg">⚠️ This will delete all whitelist addresses (affects all chains)</div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setClearModalOpen(false)} className="px-4 py-2 bg-gray-600 text-white hover:bg-gray-500 rounded">Cancel</button>
              <button onClick={clearWhitelist} className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded">Clear</button>
            </div>
          </div>
        </div>
      )}
      {settingsModalOpen && (
        <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-60 z-50">
          <div className="bg-gray-800 text-white rounded-2xl shadow-lg w-full max-w-md p-6">
            <h2 className="text-2xl font-semibold mb-4 text-center">Settings</h2>
            <div className="mb-4">
              <label className="text-sm text-gray-300 block mb-2">Minimum Balance Filter ({tokenInfo?.symbol || "Token"})</label>
              <input 
                type="number" 
                step="100"
                placeholder="100" 
                className="border rounded-xl py-2 px-2.5 text-sm bg-gray-700 placeholder:text-gray-500 border-gray-600 w-full outline-none text-white" 
                value={minBalanceFilter} 
                onChange={(e) => setMinBalanceFilter(parseFloat(e.target.value))} 
              />
              <p className="text-xs text-gray-400 mt-2">Only show holders with balance ≥ this amount</p>
            </div>
            <div className="mb-4">
              <label className="text-sm text-gray-300 block mb-2">Sort Order</label>
              <select 
                className="border rounded-xl py-2 px-2.5 text-sm bg-gray-700 border-gray-600 w-full outline-none text-white"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              >
                <option value="time">Time</option>
                <option value="balance">Balance</option>
                <option value="profitWorth">Profit Worth</option>
                <option value="currentWorth">Current Worth</option>
              </select>
              <p className="text-xs text-gray-400 mt-2">Sort the data by selected criteria</p>
            </div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => setSettingsModalOpen(false)} className="px-4 py-2 bg-gray-600 text-white hover:bg-gray-500 rounded">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Purchase;