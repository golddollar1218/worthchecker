import React, { useState, useCallback, useEffect, useRef } from "react";
import { ethers } from "ethers";
import {
  fetchWhitelist,
  parseWhitelistText,
  saveWhitelist,
  clearWhitelist as clearWhitelistApi,
  migrateLegacyWhitelistToFile,
  getWhitelistSaveHint,
} from "../api/whitelist";

const MORALIS_BASE = "https://deep-index.moralis.io";

const toMoralisProxyUrl = (endpoint) => {
  if (endpoint.startsWith(MORALIS_BASE)) {
    return endpoint.replace(MORALIS_BASE, "/api/moralis");
  }
  return endpoint;
};

const Purchase = ({ tokenAddress, network = "BSC" }) => {
  const [open, setOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [minBalanceFilter, setMinBalanceFilter] = useState(0);
  const [sortOrder, setSortOrder] = useState("time");
  const [whitelistText, setWhitelistText] = useState("");
  const [savingWhitelist, setSavingWhitelist] = useState(false);
  const [whitelistFileName] = useState("whitelist.txt");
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
  const loadIdRef = useRef(0);
  const providerRef = useRef(null);
  const totalBuyVolumeRef = useRef(0);
  const totalSellVolumeRef = useRef(0);
  const isToken0Ref = useRef(false);
  const pairVersionRef = useRef(null);
  const nativeToken = network === "BSC" ? "BNB" : "ETH";

  const showMessage = useCallback((text, type = 'success') => {
    const id = Date.now();
    setMessageQueue(prev => [...prev, { id, text, type }]);
    setTimeout(() => {
      setMessageQueue(prev => prev.filter(msg => msg.id !== id));
    }, 3000);
  }, []);

  const [unifiedWhitelist, setUnifiedWhitelist] = useState([]);
  const [whitelistReady, setWhitelistReady] = useState(false);
  const unifiedWhitelistRef = useRef([]);

  useEffect(() => {
    unifiedWhitelistRef.current = unifiedWhitelist;
  }, [unifiedWhitelist]);

  useEffect(() => {
    let cancelled = false;

    const loadWhitelist = async () => {
      try {
        let addresses = await fetchWhitelist();

        if (!cancelled && addresses.length === 0) {
          addresses = await migrateLegacyWhitelistToFile();
        }

        if (!cancelled) {
          setUnifiedWhitelist(addresses);
          unifiedWhitelistRef.current = addresses;
        }
      } catch (error) {
        console.error("Failed to load whitelist:", error);
        if (!cancelled) {
          showMessage("Failed to load whitelist file", "error");
        }
      } finally {
        if (!cancelled) setWhitelistReady(true);
      }
    };

    loadWhitelist();
    return () => {
      cancelled = true;
    };
  }, [showMessage]);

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

  const detectPairVersion = useCallback(async (pairAddr) => {
    try {
      const provider = getProvider();
      
      const V2_ABI = [
        "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)"
      ];
      
      const V3_ABI = [
        "function liquidity() view returns (uint128)",
        "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16 observationIndex, uint16 observationCardinality, uint16 observationCardinalityNext, uint8 feeProtocol, bool unlocked)"
      ];
      
      try {
        const v3Contract = new ethers.Contract(pairAddr, V3_ABI, provider);
        await v3Contract.slot0();
        return "V3";
      } catch (e) {
        // Not V3, try V2
      }
      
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
    return unifiedWhitelistRef.current;
  }, []);

  const fetchWithMoralis = useCallback(async (endpoint, retries = 3) => {
    let lastError;
    for (let attempt = 0; attempt < retries; attempt++) {
      try {
        const response = await fetch(toMoralisProxyUrl(endpoint), {
          headers: { accept: "application/json" }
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
    throw new Error(`All API retry attempts failed: ${lastError?.message || "Unknown error"}`);
  }, []);

  const fetchPairAddress = useCallback(async (tokenAddr) => {
    const chainId = getChainId(network);
    const url = `https://deep-index.moralis.io/api/v2.2/erc20/${tokenAddr}/pairs?chain=${chainId}`;
    const data = await fetchWithMoralis(url);
    if (!data || data.length === 0) return null;
    const pairs = Array.isArray(data) ? data : data.pairs || [];
    if (pairs.length === 0) return null;
    
    const wrappedTokens = {
      BSC: ['WBNB'],
      ETH: ['WETH'],
      BASE: ['WETH'] // Base uses WETH as wrapped native token
    };

    const networkWrappedTokens = wrappedTokens[network] || [];

     const mainPair = pairs.find(pairData => {
    const pairTokens = pairData.pair || [];
    const token0Symbol = pairTokens[0]?.symbol?.toUpperCase();
    const token1Symbol = pairTokens[1]?.symbol?.toUpperCase();
    return networkWrappedTokens.some(wrapped => 
      token0Symbol === wrapped || token1Symbol === wrapped
    );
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

  const findPairCreationBlock = useCallback(async (pairAddr, currentBlock) => {
    const provider = getProvider();
    let low = 0;
    let high = currentBlock;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      try {
        const code = await provider.getCode(pairAddr, mid);
        if (code && code !== "0x") {
          high = mid;
        } else {
          low = mid + 1;
        }
      } catch {
        low = mid + 1;
      }
    }
    return Math.max(0, low);
  }, [getProvider]);

  const getBlockChunkSize = () => {
    if (network === "BSC") return 4999;
    if (network === "BASE") return 2000;
    return 1000;
  };

  const batchFetchTransactions = useCallback(async (provider, hashes, batchSize = 80) => {
    const txMap = {};
    for (let i = 0; i < hashes.length; i += batchSize) {
      const batch = hashes.slice(i, i + batchSize);
      const txs = await Promise.all(
        batch.map(hash => provider.getTransaction(hash).catch(() => null))
      );
      batch.forEach((hash, idx) => {
        if (txs[idx]) txMap[hash] = txs[idx];
      });
    }
    return txMap;
  }, []);

  const fetchSwapEventsInBlockRange = useCallback(async (pairContract, fromBlock, toBlock) => {
    try {
      return await pairContract.queryFilter(pairContract.filters.Swap(), fromBlock, toBlock);
    } catch (error) {
      if (fromBlock >= toBlock) return [];
      const mid = Math.floor((fromBlock + toBlock) / 2);
      const [left, right] = await Promise.all([
        fetchSwapEventsInBlockRange(pairContract, fromBlock, mid),
        fetchSwapEventsInBlockRange(pairContract, mid + 1, toBlock),
      ]);
      return left.concat(right);
    }
  }, []);

  const fetchAllSwapEventsOnChain = useCallback(async (pairAddr, tokenAddr, startBlock, endBlock, version, onProgress) => {
    const provider = getProvider();
    const isV3 = version === "V3";

    const V2_ABI = [
      "function token0() view returns (address)",
      "event Swap(address indexed sender, uint amount0In, uint amount1In, uint amount0Out, uint amount1Out, address indexed to)"
    ];
    const V3_ABI = [
      "function token0() view returns (address)",
      "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)"
    ];

    const pairContract = new ethers.Contract(pairAddr, isV3 ? V3_ABI : V2_ABI, provider);
    const token0 = await pairContract.token0();
    const isToken0 = tokenAddr.toLowerCase() === token0.toLowerCase();
    isToken0Ref.current = isToken0;

    const chunkSize = getBlockChunkSize();
    const ranges = [];
    for (let i = startBlock; i <= endBlock; i += chunkSize) {
      ranges.push({ from: i, to: Math.min(i + chunkSize - 1, endBlock) });
    }

    const parallelCount = 16;
    const allEvents = [];

    for (let i = 0; i < ranges.length; i += parallelCount) {
      const batch = ranges.slice(i, i + parallelCount);
      const results = await Promise.all(
        batch.map(({ from, to }) => fetchSwapEventsInBlockRange(pairContract, from, to))
      );
      results.forEach(events => allEvents.push(...events));
      if (onProgress) {
        onProgress(Math.min(i + parallelCount, ranges.length), ranges.length, allEvents.length);
      }
    }

    allEvents.sort((a, b) => a.blockNumber - b.blockNumber || a.index - b.index);
    return { events: allEvents, isToken0, isV3 };
  }, [getProvider, network, fetchSwapEventsInBlockRange]);

  const parseV3SwapAmounts = (amount0, amount1, isToken0) => {
    if (isToken0) {
      if (amount0 < 0n) {
        return { isBuy: true, tokenAmount: -amount0, nativeAmount: amount1 > 0n ? amount1 : 0n };
      }
      if (amount0 > 0n) {
        return { isBuy: false, tokenAmount: amount0, nativeAmount: amount1 < 0n ? -amount1 : 0n };
      }
    } else {
      if (amount1 < 0n) {
        return { isBuy: true, tokenAmount: -amount1, nativeAmount: amount0 > 0n ? amount0 : 0n };
      }
      if (amount1 > 0n) {
        return { isBuy: false, tokenAmount: amount1, nativeAmount: amount0 < 0n ? -amount0 : 0n };
      }
    }
    return null;
  };

  const processOnChainSwapEvents = useCallback(async (swapEvents, isToken0, isV3, whitelist) => {
    const provider = getProvider();
    const whitelistSet = new Set(whitelist.map(addr => addr.toLowerCase()));
    const holders = {};
    let buyVol = 0;
    let sellVol = 0;

    const uniqueHashes = [...new Set(swapEvents.map(e => e.transactionHash))];
    const txMap = await batchFetchTransactions(provider, uniqueHashes);

    for (const event of swapEvents) {
      const tx = txMap[event.transactionHash];
      if (!tx) continue;

      const trader = tx.from.toLowerCase();
      if (whitelistSet.has(trader)) continue;

      let isBuy, tokenAmount, nativeAmount;

      if (isV3) {
        const { amount0, amount1 } = event.args;
        const parsed = parseV3SwapAmounts(amount0, amount1, isToken0);
        if (!parsed) continue;
        ({ isBuy, tokenAmount, nativeAmount } = parsed);
      } else {
        const { amount0In, amount1In, amount0Out, amount1Out } = event.args;
        isBuy = isToken0 ? (amount0Out > 0n && amount1In > 0n) : (amount1Out > 0n && amount0In > 0n);
        if (isBuy) {
          tokenAmount = isToken0 ? amount0Out : amount1Out;
          nativeAmount = isToken0 ? amount1In : amount0In;
        } else {
          tokenAmount = isToken0 ? amount0In : amount1In;
          nativeAmount = isToken0 ? amount1Out : amount0Out;
        }
      }

      const tokenAmountNum = Number(tokenAmount);
      const nativeAmountNum = Number(ethers.formatEther(nativeAmount));
      if (!tokenAmountNum && !nativeAmountNum) continue;

      if (!holders[trader]) {
        holders[trader] = {
          address: trader,
          tokenBalance: 0,
          totalBuyWorth: 0,
          totalSellWorth: 0,
          buyCount: 0,
          sellCount: 0,
          lastUpdate: Date.now(),
        };
      }

      if (isBuy) {
        holders[trader].tokenBalance += tokenAmountNum;
        holders[trader].totalBuyWorth += nativeAmountNum;
        holders[trader].buyCount += 1;
        buyVol += nativeAmountNum;
      } else {
        holders[trader].tokenBalance -= tokenAmountNum;
        holders[trader].totalSellWorth += nativeAmountNum;
        holders[trader].sellCount += 1;
        sellVol += nativeAmountNum;
      }
      holders[trader].lastUpdate = Date.now();
    }

    return { holders, buyVol, sellVol };
  }, [getProvider, batchFetchTransactions]);

  const mergeOnChainHolders = useCallback((target, source) => {
    Object.keys(source).forEach(addr => {
      if (!target[addr]) {
        target[addr] = { ...source[addr] };
      } else {
        target[addr].tokenBalance += source[addr].tokenBalance;
        target[addr].totalBuyWorth += source[addr].totalBuyWorth;
        target[addr].totalSellWorth += source[addr].totalSellWorth;
        target[addr].buyCount += source[addr].buyCount;
        target[addr].sellCount += source[addr].sellCount;
        target[addr].lastUpdate = Math.max(target[addr].lastUpdate, source[addr].lastUpdate);
      }
    });
  }, []);

  const checkApprovals = useCallback(async (holderAddresses, tokenAddr, pairAddr) => {
    const provider = getProvider();
    const ERC20_ABI = ["function allowance(address owner, address spender) view returns (uint256)"];
    const tokenContract = new ethers.Contract(tokenAddr, ERC20_ABI, provider);
    
    const routerAddresses = {
      BSC: [
        "0x10ED43C718714eb63d5aA57B78B54704E256024E", // PancakeSwap V2 Router
        "0x13f4EA83D0bd40E75C8222255bc855a974568Dd4", // PancakeSwap V3 Router
      ],
      ETH: [
        "0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D", // Uniswap V2 Router
        "0xE592427A0AEce92De3Edee1F18E0157C05861564", // Uniswap V3 Router
      ],
      BASE: [
        "0x4752ba5dbc23f44d87826276bf6fd6b1c372ad24", // Uniswap V2 Router
        "0x2626664c2603336E57B271c5C0b26F421741e481", // Uniswap V3 SwapRouter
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
          console.error(`Error checking approval for ${address}:`, error);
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

  const buildPurchaseList = useCallback((holders, currentPrice, decimals, whitelist = []) => {
    const whitelistSet = new Set(whitelist.map(addr => addr.toLowerCase()));
    return Object.values(holders)
      .filter(h => h.tokenBalance > 0.0001 && !whitelistSet.has(h.address.toLowerCase()))
      .map((h, idx) => {
        const tokenBalanceFormatted = h.tokenBalance / Math.pow(10, decimals);
        const currentWorth = tokenBalanceFormatted * currentPrice;
        const profitWorth = h.totalBuyWorth - h.totalSellWorth;
        return {
          id: idx + 1,
          address: h.address,
          balance: tokenBalanceFormatted,
          profitWorth,
          currentWorth,
          buyCount: h.buyCount,
          sellCount: h.sellCount,
          lastUpdate: h.lastUpdate || Date.now(),
          hasApproval: false
        };
      })
      .sort((a, b) => b.lastUpdate - a.lastUpdate);
  }, []);

  const loadApprovalsInBackground = useCallback(async (purchaseList, tokenAddr, pairAddr, loadId) => {
    if (purchaseList.length === 0) return;
    const approvalMap = await checkApprovals(purchaseList.map(p => p.address), tokenAddr, pairAddr);
    if (loadId !== loadIdRef.current) return;
    setPurchases(prev => prev.map(p => ({
      ...p,
      hasApproval: approvalMap[p.address.toLowerCase()] || false
    })));
  }, [checkApprovals]);

  const convertHoldersToPurchases = useCallback(async (holders, currentPrice, decimals, whitelist = [], tokenAddr = null, pairAddr = null, skipApprovals = false) => {
    const purchaseList = buildPurchaseList(holders, currentPrice, decimals, whitelist);

    if (!skipApprovals && tokenAddr && pairAddr && purchaseList.length > 0) {
      const approvalMap = await checkApprovals(purchaseList.map(p => p.address), tokenAddr, pairAddr);
      purchaseList.forEach(purchase => {
        purchase.hasApproval = approvalMap[purchase.address.toLowerCase()] || false;
      });
    }

    return purchaseList;
  }, [buildPurchaseList, checkApprovals]);

  const loadData = useCallback(async () => {
    if (!tokenAddress || tokenAddress.length !== 42) {
      showMessage("Invalid token address", "error");
      return;
    }

    const loadId = ++loadIdRef.current;
    const isStale = () => loadId !== loadIdRef.current;

    setLoading(true);
    setProgressText("Starting...");
    isInitialLoadRef.current = false;
    holderDataRef.current = {};
    totalBuyVolumeRef.current = 0;
    totalSellVolumeRef.current = 0;
    setTotalBuyVolume(0);
    setTotalSellVolume(0);
    setPurchases([]);

    try {
      setProgressText("Loading token data...");
      const [metadata, pairAddr, price, currentBlock] = await Promise.all([
        fetchTokenMetadata(tokenAddress),
        fetchPairAddress(tokenAddress),
        fetchTokenPrice(tokenAddress),
        fetchCurrentBlock(),
      ]);

      if (isStale()) return;
      if (!metadata) throw new Error("Token not found");
      if (!pairAddr) throw new Error("No trading pair found");

      setTokenInfo(metadata);
      tokenDecimalsRef.current = metadata.decimals;
      pairAddressRef.current = pairAddr;
      lastBlockRef.current = currentBlock;

      const [creationBlock, version] = await Promise.all([
        findPairCreationBlock(pairAddr, currentBlock),
        detectPairVersion(pairAddr),
      ]);
      if (isStale()) return;

      pairVersionRef.current = version;
      setPairVersion(version);

      setProgressText(`Loading on-chain swaps (block ${creationBlock} → ${currentBlock})...`);
      const { events, isToken0, isV3 } = await fetchAllSwapEventsOnChain(
        pairAddr,
        tokenAddress,
        creationBlock,
        currentBlock,
        version,
        (done, total, count) => setProgressText(`Loading on-chain swaps... ${done}/${total} chunks (${count} events)`)
      );

      if (isStale()) return;

      setProgressText(`Processing ${events.length} swaps...`);
      const currentWhitelist = getCurrentWhitelist();
      const { holders, buyVol, sellVol } = await processOnChainSwapEvents(
        events,
        isToken0,
        isV3,
        currentWhitelist
      );
      holderDataRef.current = holders;
      totalBuyVolumeRef.current = buyVol;
      totalSellVolumeRef.current = sellVol;
      setTotalBuyVolume(buyVol);
      setTotalSellVolume(sellVol);

      const finalList = buildPurchaseList(holders, price, metadata.decimals, currentWhitelist);
      setPurchases(finalList);
      setProgressText("");
      isInitialLoadRef.current = true;
      showMessage(`✅ Loaded ${finalList.length} holders (${events.length} swaps)`, "success");

      loadApprovalsInBackground(finalList, tokenAddress, pairAddr, loadId);
    } catch (error) {
      if (!isStale()) {
        showMessage(`❌ ${error.message}`, "error");
        isInitialLoadRef.current = false;
      }
    } finally {
      if (!isStale()) {
        setLoading(false);
      }
    }
  }, [tokenAddress, showMessage, fetchTokenMetadata, fetchPairAddress, fetchTokenPrice, fetchCurrentBlock, findPairCreationBlock, fetchAllSwapEventsOnChain, processOnChainSwapEvents, buildPurchaseList, loadApprovalsInBackground, getCurrentWhitelist, detectPairVersion]);

  const autoRefreshData = useCallback(async () => {
    if (!isInitialLoadRef.current || !tokenAddress || !pairAddressRef.current) return;
    try {
      const currentBlock = await fetchCurrentBlock();
      if (currentBlock <= lastBlockRef.current) {
        const price = await fetchTokenPrice(tokenAddress);
        const whitelist = getCurrentWhitelist();
        const updatedList = await convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist, tokenAddress, pairAddressRef.current, true);
        setPurchases(updatedList);
        return;
      }
      const price = await fetchTokenPrice(tokenAddress);
      const isV3 = pairVersionRef.current === "V3";
      const V2_ABI = [
        "event Swap(address indexed sender, uint amount0In, uint amount1In, uint amount0Out, uint amount1Out, address indexed to)"
      ];
      const V3_ABI = [
        "event Swap(address indexed sender, address indexed recipient, int256 amount0, int256 amount1, uint160 sqrtPriceX96, uint128 liquidity, int24 tick)"
      ];
      const provider = getProvider();
      const pairContract = new ethers.Contract(pairAddressRef.current, isV3 ? V3_ABI : V2_ABI, provider);
      const newEvents = await pairContract.queryFilter(
        pairContract.filters.Swap(),
        lastBlockRef.current + 1,
        currentBlock
      );

      if (newEvents.length === 0) {
        lastBlockRef.current = currentBlock;
        const whitelist = getCurrentWhitelist();
        const updatedList = await convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist, tokenAddress, pairAddressRef.current, true);
        setPurchases(updatedList);
        return;
      }

      const whitelist = getCurrentWhitelist();
      const { holders: newHolders, buyVol, sellVol } = await processOnChainSwapEvents(
        newEvents,
        isToken0Ref.current,
        isV3,
        whitelist
      );
      mergeOnChainHolders(holderDataRef.current, newHolders);
      totalBuyVolumeRef.current += buyVol;
      totalSellVolumeRef.current += sellVol;
      setTotalBuyVolume(totalBuyVolumeRef.current);
      setTotalSellVolume(totalSellVolumeRef.current);
      const updatedList = await convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist, tokenAddress, pairAddressRef.current, true);
      const previousAddresses = new Set(purchases.map(p => p.address));
      const newHolderAddresses = [];
      updatedList.forEach(purchase => {
        if (!previousAddresses.has(purchase.address)) {
          purchase.isNew = true;
          newHolderAddresses.push(purchase.address);
          setTimeout(() => {
            setPurchases(prev => prev.map(p => p.address === purchase.address ? { ...p, isNew: false } : p));
          }, 10000);
        }
      });
      if (newHolderAddresses.length > 0) {
        const approvalMap = await checkApprovals(newHolderAddresses, tokenAddress, pairAddressRef.current);
        updatedList.forEach(purchase => {
          if (newHolderAddresses.includes(purchase.address)) {
            purchase.hasApproval = approvalMap[purchase.address.toLowerCase()] || false;
          }
        });
      }
      setPurchases(updatedList);
      lastBlockRef.current = currentBlock;
      const newHoldersCount = updatedList.filter(p => p.isNew).length;
      if (newHoldersCount > 0) {
        showMessage(`✨ ${newHoldersCount} new holder(s) detected!`, "success");
      }
    } catch (error) {
      console.error('[Auto-refresh] Error:', error);
    }
  }, [tokenAddress, fetchCurrentBlock, fetchTokenPrice, getProvider, getCurrentWhitelist, convertHoldersToPurchases, processOnChainSwapEvents, mergeOnChainHolders, purchases, showMessage, checkApprovals]);

  useEffect(() => {

    setPurchases([]);
    setTokenInfo(null);
    setPairVersion(null);
    setTotalBuyVolume(0);
    setTotalSellVolume(0);
    loadIdRef.current += 1;
    holderDataRef.current = {};
    totalBuyVolumeRef.current = 0;
    totalSellVolumeRef.current = 0;
    lastBlockRef.current = 0;
    pairAddressRef.current = null;
    pairVersionRef.current = null;
    isInitialLoadRef.current = false;

    if (tokenAddress && whitelistReady) loadData();
  }, [tokenAddress, network, whitelistReady, loadData]);

  useEffect(() => {
    if (!isInitialLoadRef.current || !tokenAddress) return;
    const interval = setInterval(() => autoRefreshData(), 10000);
    return () => clearInterval(interval);
  }, [tokenAddress, autoRefreshData]);

  const openWhitelistModal = async () => {
    setOpen(true);
    try {
      const addresses = await fetchWhitelist();
      setUnifiedWhitelist(addresses);
      unifiedWhitelistRef.current = addresses;
      setWhitelistText(addresses.join("\n"));
    } catch (error) {
      showMessage(`❌ ${error.message}`, "error");
    }
  };

  const handleOk = async () => {
    const addresses = parseWhitelistText(whitelistText);
    if (addresses.length === 0) {
      showMessage("No valid addresses", "warning");
      return;
    }

    setSavingWhitelist(true);
    try {
      const { addresses: updated, method } = await saveWhitelist(addresses);
      setUnifiedWhitelist(updated);
      unifiedWhitelistRef.current = updated;
      setOpen(false);
      setWhitelistText("");
      showMessage(`✅ ${getWhitelistSaveHint(method)} (${updated.length} address(es))`, "success");
      if (tokenAddress) setTimeout(() => loadData(), 100);
    } catch (error) {
      showMessage(`❌ ${error.message}`, "error");
    } finally {
      setSavingWhitelist(false);
    }
  };

  const clearWhitelist = async () => {
    try {
      const { addresses: updated } = await clearWhitelistApi();
      setUnifiedWhitelist(updated);
      unifiedWhitelistRef.current = updated;
      setClearModalOpen(false);
      showMessage(`${whitelistFileName} cleared`, "success");
      if (tokenAddress) setTimeout(() => loadData(), 100);
    } catch (error) {
      showMessage(`❌ ${error.message}`, "error");
    }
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
    <div className="py-4 px-6 rounded-sm shadow-sm bg-[#142028] my-8 min-w-xs">
      <style>{`@keyframes slideInFromTop { 0% { transform: translateY(-20px); opacity: 0; } 100% { transform: translateY(0); opacity: 1; } }`}</style>
      <div className="fixed top-4 right-4 z-50 space-y-2 ">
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
          <button className="px-4 py-2 bg-green-500 hover:brightness-95 transition-all rounded-lg text-white font-semibold" onClick={openWhitelistModal}>Whitelist</button>
          <button onClick={() => setClearModalOpen(true)} className="px-3 py-2 bg-red-500 hover:brightness-95 transition-all rounded-lg text-white font-semibold text-sm">Clear</button>
        </div>
      </div>
      <div className="bg-[#143038] rounded-lg overflow-x-auto">
        <table className="table-auto w-full">
          <thead>
            <tr className="border-b border-[#25343f] bg-[#1a2830]">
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
                <tr key={purchase.id} className={`border-b border-[#25343f] hover:bg-[#1a2830] transition-all ${purchase.isNew ? "bg-green-900 bg-opacity-30" : ""}`} style={{ animation: purchase.isNew ? 'slideInFromTop 0.5s ease-out' : 'none' }}>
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
          <div className="bg-[#1e2a35] text-white rounded-2xl shadow-lg w-full max-w-md p-6">
            <h2 className="text-2xl font-semibold mb-4 text-center">Add Whitelist</h2>
            <textarea rows={4} placeholder="Enter wallet addresses (comma, semicolon, space, or new line)..." className="border rounded-xl py-2 px-2.5 text-sm bg-[#23323c] placeholder:text-[#3a4956] border-[#3a4956] w-full outline-none mt-2 h-60 text-white" value={whitelistText} onChange={(e) => setWhitelistText(e.target.value)} disabled={savingWhitelist} />
            <div className="text-xs text-gray-400 mt-3">💾 {whitelistFileName}: {parseWhitelistText(whitelistText).length} valid address(es) — loaded from /whitelist.txt</div>
            <div className="flex justify-end gap-3 mt-6">
              <button onClick={() => { setOpen(false); setWhitelistText(""); }} disabled={savingWhitelist} className="px-4 py-2 bg-gray-600 text-white hover:bg-gray-500 rounded disabled:opacity-50">Cancel</button>
              <button onClick={handleOk} disabled={savingWhitelist} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded disabled:opacity-50">
                {savingWhitelist ? "Saving..." : "Save"}
              </button>
            </div>
          </div>
        </div>
      )}
      {clearModalOpen && (
        <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-60 z-50">
          <div className="bg-[#1e2a35] text-white rounded-2xl shadow-lg w-full max-w-md p-6">
            <h2 className="text-2xl font-semibold mb-4 text-center">Clear Whitelist</h2>
            <div className="text-xs text-gray-400 mt-3">💾 Saved in file: {whitelistFileName} ({unifiedWhitelist.length} address(es))</div>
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
          <div className="bg-[#1e2a35] text-white rounded-2xl shadow-lg w-full max-w-md p-6">
            <h2 className="text-2xl font-semibold mb-4 text-center">Settings</h2>
            <div className="mb-4">
              <label className="text-sm text-gray-300 block mb-2">Minimum Balance Filter ({tokenInfo?.symbol || "Token"})</label>
              <input 
                type="number" 
                step="100"
                placeholder="100" 
                className="border rounded-xl py-2 px-2.5 text-sm bg-[#23323c] placeholder:text-[#3a4956] border-[#3a4956] w-full outline-none text-white" 
                value={minBalanceFilter} 
                onChange={(e) => setMinBalanceFilter(parseFloat(e.target.value))} 
              />
              <p className="text-xs text-gray-400 mt-2">Only show holders with balance ≥ this amount</p>
            </div>
            <div className="mb-4">
              <label className="text-sm text-gray-300 block mb-2">Sort Order</label>
              <select 
                className="border rounded-xl py-2 px-2.5 text-sm bg-[#23323c] border-[#3a4956] w-full outline-none text-white"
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