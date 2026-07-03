import React, { useState, useEffect, useCallback, useRef } from "react";
import { ethers } from "ethers";

const PurchaseList = ({ tokenAddress, network = "BSC" }) => {
  const [open, setOpen] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [whitelistText, setWhitelistText] = useState("");
  const [purchases, setPurchases] = useState([]);
  const [tokenInfo, setTokenInfo] = useState(null);
  const [messageQueue, setMessageQueue] = useState([]);
  const [whitelistChain, setWhitelistChain] = useState("BSC");
  const [clearChain, setClearChain] = useState("BSC");
  const [totalBuyVolume, setTotalBuyVolume] = useState(0);
  const [totalSellVolume, setTotalSellVolume] = useState(0);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressText, setProgressText] = useState("");
  const [lastUpdateTime, setLastUpdateTime] = useState(null);
  const [isAutoUpdating, setIsAutoUpdating] = useState(false);
  const [currentTokenPrice, setCurrentTokenPrice] = useState(0);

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
  
  // Add multiple API keys here - using useRef to avoid re-renders
  const MORALIS_API_KEYS = useRef([
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImMwZGM2MmU1LTFjZTItNGFhYi1hOGQ3LTU3MDU2M2Y0OWY2NSIsIm9yZ0lkIjoiNDc5NjAyIiwidXNlcklkIjoiNDkzNDEwIiwidHlwZUlkIjoiZjVkMjlkNzEtOTcxNS00MjIwLWEyMmEtMzk3NWUyNGVmMGJhIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjIzMjcwODIsImV4cCI6NDkxODA4NzA4Mn0.6gzCFUh1QCqGmfqVZBBzhaC4G20TPWiUQY62hswrSjo",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjMxMDMyOWQ2LTBhYjEtNDAwNy1hMjRlLWNjZjRlNDVhNGZlMCIsIm9yZ0lkIjoiNDgwMjY5IiwidXNlcklkIjoiNDk0MDkyIiwidHlwZUlkIjoiMTljMjM2NmMtNzU3ZS00NzlhLWJkMjEtZTUyYzJkMDUyNzAxIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjI2NDQ0ODAsImV4cCI6NDkxODQwNDQ4MH0.vacydRpKJ9GXd_kCJM6O2QY7bRAqItrnqAuasTs0-BE",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImFkNzNmMjcyLTI1ZDEtNDQ0OC1iNDU4LTg0NWU5NzU3Mzk4YiIsIm9yZ0lkIjoiNDgwMzIxIiwidXNlcklkIjoiNDk0MTQ2IiwidHlwZUlkIjoiYzIwNWEzZGQtNTkzOS00YWU2LWE3YzgtNGJhNzgwOTQzNjliIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjI2NzY4NDUsImV4cCI6NDkxODQzNjg0NX0.XulHUuxLb4Ad8GpO6LoUP-km-zJTamXICOpWsPpmn2U",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjUzYTVjYTgxLWVkMjAtNDE5YS1iODk1LWQyNzY1MTlmNDlmMiIsIm9yZ0lkIjoiNDgxMTA4IiwidXNlcklkIjoiNDk0OTYzIiwidHlwZUlkIjoiZTg0MzRjOTktNWUzYy00NzU2LTliOWMtMTA5OTI0ZGFmOTg5IiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjMwMTg3NDAsImV4cCI6NDkxODc3ODc0MH0.vaUbrddMxnG6kV3KLd_YuGOve0NsdTelMNwLAN2RlWU",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImQ0Y2IzNjIyLWI5MmYtNGRmMi1hYjNiLWVmZjMxZTk1NmFkNSIsIm9yZ0lkIjoiNDgwOTE5IiwidXNlcklkIjoiNDk0NzY2IiwidHlwZUlkIjoiMzQyZDMzOTktMDRkOC00MjhkLWE0ZWEtNGY3ZDlkY2U2MTJmIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjI5MzQwMjIsImV4cCI6NDkxODY5NDAyMn0.Srhk6cFMuoIAyJX-1tQt_7vNAu1_kDY3ov1mzlwGzLg",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjVkNzM1ZmE1LTkyZjYtNDQzMy1hMDA5LTA3YjVlZjRiZDQ3NCIsIm9yZ0lkIjoiNDc5NDA3IiwidXNlcklkIjoiNDkzMjA5IiwidHlwZUlkIjoiM2Q4NDM4YWItYmMzZS00OGUzLWEwOTUtNzk0YTM0MDhlOTNkIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjIyMzgzOTEsImV4cCI6NDkxNzk5ODM5MX0.qPXMEKUhFLb5Xf1ybPE__Pu7ZIhGaOrxIcrzTBmeArM",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjAyMTgzZWRlLTBhOTUtNDYxYy1hZTcwLTg3OTA1Nzg2Y2RlNyIsIm9yZ0lkIjoiNDgxMjQyIiwidXNlcklkIjoiNDk1MTAzIiwidHlwZUlkIjoiM2IwZDM5MDMtZjI0Ny00YWQzLTk1YmEtZDdiNDVkODI1ZWVkIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjMwNzYxMjksImV4cCI6NDkxODgzNjEyOX0.eGQCLdmgZYYwB7CkN8-MqY6wTGKnwvYVyVhmxb0NMg0",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjA1ODEyYjUwLTBmNTMtNDEwYS1iMmQwLWZlMzY5OTcxM2I5YiIsIm9yZ0lkIjoiNDgwMzQ5IiwidXNlcklkIjoiNDk0MTc0IiwidHlwZUlkIjoiZjFlYjFmYjAtNTNjOS00ZWQ5LThmZWUtMDE0NGM1N2RmYTRhIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjI2ODgzODYsImV4cCI6NDkxODQ0ODM4Nn0.DBA66Dlg9o_ZpTI0QrzVIGLIpD5e40HSn6RczdM_PKQ",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImFjZDAyNTgyLTYxNzgtNDZmNi1iNjU2LWQ5NTQ0MDRkNzE1MiIsIm9yZ0lkIjoiNDgyMDQ0IiwidXNlcklkIjoiNDk1OTIxIiwidHlwZUlkIjoiMmUwM2ZkYmMtZmU5Ni00YjJmLWFhODEtYzMyNDQyY2I0MTM1IiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTAwMTAsImV4cCI6NDkxOTI3MDAxMH0.aSDYAwMNclfrNRY_t767176d2-S6z6f8yDVcaUHdGbU",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjM5NjAzNjhiLWIyNWEtNGU5Ny1iNWFhLTBjY2M5ZjQ4M2VlMSIsIm9yZ0lkIjoiNDgyMDQ2IiwidXNlcklkIjoiNDk1OTIzIiwidHlwZUlkIjoiY2NmMGRiMmEtNTQ2Yi00Y2ZhLWJmZjktNzQ2MDA4Yjg4Mzg5IiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTAxMDIsImV4cCI6NDkxOTI3MDEwMn0.J_PNPIZNAV8-_E4em6VwDj-InAzYnkQYfU6ZR3_Uy08",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImU0MjIzYWMzLWY5ODgtNDU2OC1hYmM2LTcxYzIzNGM3ZDU3OCIsIm9yZ0lkIjoiNDgyMDQ3IiwidXNlcklkIjoiNDk1OTI0IiwidHlwZUlkIjoiNTlkNTg0MGMtNzE2NC00YzQ0LWI4OWQtNzYwNjE2MTc3NmI3IiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTAyMTMsImV4cCI6NDkxOTI3MDIxM30.BvATXpRuSLF6yugc7lPFRoLuvOI4PZq1r-2gy-iinZo",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjBmM2Q3YzllLTdjMWUtNDU1ZS1hZGU2LWJkNjI3NTUzZTAzOCIsIm9yZ0lkIjoiNDgyMDQ5IiwidXNlcklkIjoiNDk1OTI2IiwidHlwZUlkIjoiNTg5OWQ4MzgtNmEyMi00NmUxLWIyMWUtNzE2MTgzYTNmOTJhIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTA0MjMsImV4cCI6NDkxOTI3MDQyM30.2orbdRSIgFAH3Zrw1AzJcEywbgtLgWsZmR7TE6FjhOM",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImU1N2RmY2IxLTM0OTItNGQ1MS1hN2NkLTEzYzQ1YTE0OWM0NSIsIm9yZ0lkIjoiNDgyMDUwIiwidXNlcklkIjoiNDk1OTI3IiwidHlwZUlkIjoiMWZjZThkZjYtMzQ3Ny00OTE4LTgyZmYtNzA4MGM1MWM5MDJlIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTA1MzgsImV4cCI6NDkxOTI3MDUzOH0.zjOWxODBNXnNPIuujHk23MH-HAi5E-xHb_yE2lo9-Bc",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImFmZDc3NTU4LWFhNDYtNGUwOS04ZjZlLTM3MzhjZmFjY2ZlMSIsIm9yZ0lkIjoiNDgyMDUxIiwidXNlcklkIjoiNDk1OTI4IiwidHlwZUlkIjoiMWVmY2RlOGQtZjhlMC00MGFhLWExNzAtNzM1NDZlYTM1YWYyIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTA2NDYsImV4cCI6NDkxOTI3MDY0Nn0.h9Pm2MPSg7algAqD-_g3_MQ9krqFZEyFQszTfe8sX1U",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjZhNDljOTZmLTQwNDctNGQ0MC04NTZjLTE2ZjEyMDIzODczNCIsIm9yZ0lkIjoiNDgyMDUyIiwidXNlcklkIjoiNDk1OTI5IiwidHlwZUlkIjoiMmZiMjRlNjYtMzM1Mi00YTBlLTg0YjEtZjNmNDg1NDEyMmQzIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTA3MzMsImV4cCI6NDkxOTI3MDczM30.4S1bJ1qlmN5-m7F3wsDuqe2gQC9-1NwkyXnTwJ_3doY",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjRhMGJkZGQ2LTVlNTgtNGU5Ni1iNjI4LWYxOWZlYTYyNjE2NSIsIm9yZ0lkIjoiNDgyMDUzIiwidXNlcklkIjoiNDk1OTMwIiwidHlwZUlkIjoiMWY3MWE0NTItYzQ0My00YTVmLWI3NTctNjViMDlhOTQ2NWZlIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTA4NjgsImV4cCI6NDkxOTI3MDg2OH0.9ATY7AdjSEpUq9zVq2zSURRGfGb5WPoDSZ-k6-lL6FA",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjRlM2ZhNWUyLTk1MWEtNGM3Ny1hMjQzLTNlYjZjNDFmMzk3NSIsIm9yZ0lkIjoiNDgyMDU0IiwidXNlcklkIjoiNDk1OTMxIiwidHlwZUlkIjoiNTBjMTdiNjgtODNlNi00MTE2LWI4YmQtOWUzZmQ0MjQxNjM0IiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTA5NjYsImV4cCI6NDkxOTI3MDk2Nn0.JrRkFE8APv_NjsoyRi_H48t4zZtewWJnS63jao17ThY",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjNjZTFjODJhLTI3NDctNDdkNC1iNGJiLWY2MWZjZDQ2MTNmMyIsIm9yZ0lkIjoiNDgyMDU2IiwidXNlcklkIjoiNDk1OTMzIiwidHlwZUlkIjoiMTVhNWJhODgtNjllZi00Y2M3LTk1ZGQtYTc1MjNhOWUyNTUzIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTExMzEsImV4cCI6NDkxOTI3MTEzMX0.4WrTejj5S2RdSX7fPgMDJeJ-ZrofewfzIjq_RH0eAWA",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6IjM0MGU1OWRmLWMxZWYtNGUwZS1hOGJmLTlkZDQ5Njk4MWJmOSIsIm9yZ0lkIjoiNDgyMDU3IiwidXNlcklkIjoiNDk1OTM0IiwidHlwZUlkIjoiYjlmODA5NzQtZGU2My00YTVjLTk0MmEtYjQ3MGExYjYxMTUwIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTEyNDEsImV4cCI6NDkxOTI3MTI0MX0.oUqBftf_3ec4BjBu0Ox04ptmRvdC_olfi4amzy8aUNs",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJub25jZSI6ImEwNGU3ZTUwLWY2NDQtNDVhZC1hZGYzLTgxZThjMzUzNTE2NiIsIm9yZ0lkIjoiNDgyMDU4IiwidXNlcklkIjoiNDk1OTM1IiwidHlwZUlkIjoiYTVlNmQ5MjEtZWIwZi00ODRkLWIwOTAtOWU1Yzg4Y2VkYjRmIiwidHlwZSI6IlBST0pFQ1QiLCJpYXQiOjE3NjM1MTEzOTIsImV4cCI6NDkxOTI3MTM5Mn0.daTxcIJ3cOHvHgHsn8XocViTvQHVClp5C5IS511HLG8"
  ]);
  
  const getNextApiKey = useCallback(() => {
    const keys = MORALIS_API_KEYS.current;
    const key = keys[apiKeyIndexRef.current];
    apiKeyIndexRef.current = (apiKeyIndexRef.current + 1) % keys.length;
    return key;
  }, []);

  const nativeToken = network === "BSC" ? "BNB" : network === "ETH" ? "ETH" : "XPL";

  const showMessage = useCallback((text, type = 'success') => {
    const id = Date.now();
    setMessageQueue(prev => [...prev, { id, text, type }]);
    setTimeout(() => {
      setMessageQueue(prev => prev.filter(msg => msg.id !== id));
    }, 3000);
  }, []);

  const STORAGE_KEY = 'crypto_whitelist_data_v1';

  const saveWhitelistsToStorage = (bsc, eth, xpl) => {
    try {
      const data = { bsc, eth, xpl, timestamp: Date.now() };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (error) {
      console.error("Failed to save whitelist:", error);
    }
  };
  
  const loadWhitelistsFromStorage = () => {
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        return {
          bsc: parsed.bsc || [],
          eth: parsed.eth || [],
          xpl: parsed.xpl || []
        };
      }
    } catch (error) {
      console.error("Failed to load whitelist:", error);
    }
    return { bsc: [], eth: [], xpl: [] };
  };

  const storedData = loadWhitelistsFromStorage();
  const [whitelistsBSC, setWhitelistsBSC] = useState(storedData.bsc);
  const [whitelistsETH, setWhitelistsETH] = useState(storedData.eth);
  const [whitelistsXPL, setWhitelistsXPL] = useState(storedData.xpl);
  
  useEffect(() => {
    saveWhitelistsToStorage(whitelistsBSC, whitelistsETH, whitelistsXPL);
  }, [whitelistsBSC, whitelistsETH, whitelistsXPL]);

  const getProvider = useCallback(() => {
    if (providerRef.current) return providerRef.current;
    
    const rpcUrls = {
      BSC: "https://bsc.blockrazor.xyz",
      ETH: "https://ethereum.publicnode.com",
      XPL: "https://rpc.astar.network:8545"
    };
    
    const rpcUrl = rpcUrls[network];
    providerRef.current = new ethers.JsonRpcProvider(rpcUrl);
    return providerRef.current;
  }, [network]);

  const getChainId = (networkName) => {
    const chainIds = { BSC: "0x38", ETH: "0x1", XPL: "0x250" };
    return chainIds[networkName];
  };

  const getCurrentWhitelist = useCallback(() => {
    if (network === "BSC") return whitelistsBSC;
    if (network === "ETH") return whitelistsETH;
    return whitelistsXPL;
  }, [network, whitelistsBSC, whitelistsETH, whitelistsXPL]);

  const fetchWithMoralis = useCallback(async (endpoint, retries = 3) => {
    let lastError;
    
    for (let attempt = 0; attempt < retries; attempt++) {
      const apiKey = getNextApiKey();
      try {
        const response = await fetch(endpoint, {
          headers: {
            "accept": "application/json",
            "X-API-Key": apiKey
          }
        });

        if (!response.ok) {
          if (response.status === 429 && attempt < retries - 1) {
            console.log(`Rate limit hit, waiting before retry ${attempt + 1}/${retries}`);
            await new Promise(resolve => setTimeout(resolve, 1000));
            continue;
          }
          throw new Error(`Moralis API error: ${response.status}`);
        }

        const data = await response.json();
        console.log(`API call successful with key index ${apiKeyIndexRef.current - 1}`);
        return data;
        
      } catch (error) {
        lastError = error;
        console.error(`Attempt ${attempt + 1}/${retries} failed:`, error.message);
        
        if (attempt < retries - 1) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }
      }
    }
    
    // If we get here, all retries failed
    throw new Error(`All API retry attempts failed: ${lastError?.message || 'Unknown error'}`);
  }, [getNextApiKey]);

  const fetchPairAddress = useCallback(async (tokenAddr) => {
    try {
      const chainId = getChainId(network);
      const url = `https://deep-index.moralis.io/api/v2.2/erc20/${tokenAddr}/pairs?chain=${chainId}`;
      const data = await fetchWithMoralis(url);
      
      if (!data || data.length === 0) {
        return null;
      }

      const pairs = Array.isArray(data) ? data : data.pairs || [];
      
      if (pairs.length === 0) {
        return null;
      }

      const mainPair = pairs.find(pairData => {
        const pairTokens = pairData.pair || [];
        const token0Symbol = pairTokens[0]?.symbol?.toUpperCase();
        const token1Symbol = pairTokens[1]?.symbol?.toUpperCase();
        return token0Symbol === 'WBNB' || token0Symbol === 'WETH' || token0Symbol === 'WXPL' ||
               token1Symbol === 'WBNB' || token1Symbol === 'WETH' || token1Symbol === 'WXPL';
      }) || pairs[0];

      const pairAddress = mainPair.pair_address || mainPair.pairAddress;
      return pairAddress;
    } catch (error) {
      console.error("Error fetching pair address:", error);
      throw error;
    }
  }, [network, fetchWithMoralis]);

  const fetchTokenMetadata = useCallback(async (tokenAddr) => {
    const chainId = getChainId(network);
    const url = `https://deep-index.moralis.io/api/v2.2/erc20/metadata?chain=${chainId}&addresses%5B0%5D=${tokenAddr}`;
    const data = await fetchWithMoralis(url);
    
    if (data && data.length > 0) {
      const token = data[0];
      return {
        name: token.name || "Unknown",
        symbol: token.symbol || "???",
        decimals: parseInt(token.decimals) || 18
      };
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
      console.error("Error fetching price:", error);
      return 0;
    }
  }, [network, fetchWithMoralis]);

  const fetchSwapEventsFromBlockchain = useCallback(async (pairAddr, tokenAddr, startBlock, endBlock) => {
    const provider = getProvider();
    const PAIR_ABI = [
      "function token0() view returns (address)",
      "event Swap(address indexed sender, uint amount0In, uint amount1In, uint amount0Out, uint amount1Out, address indexed to)"
    ];
    
    const pairContract = new ethers.Contract(pairAddr, PAIR_ABI, provider);
    const token0 = await pairContract.token0();
    const isToken0 = tokenAddr.toLowerCase() === token0.toLowerCase();
    isToken0Ref.current = isToken0;

    const CHUNK_SIZE = network === "BSC" ? 4999 : 1000;
    const allEvents = [];
    
    for (let i = startBlock; i <= endBlock; i += CHUNK_SIZE) {
      const from = i;
      const to = Math.min(i + CHUNK_SIZE - 1, endBlock);
      
      try {
        const events = await pairContract.queryFilter(
          pairContract.filters.Swap(),
          from,
          to
        );
        allEvents.push(...events);
        
        const processed = ((to - startBlock) / (endBlock - startBlock)) * 100;
        setProgress(Math.min(70 + processed * 0.25, 95));
        setProgressText(`Processing blockchain events (${allEvents.length})...`);
      } catch (error) {
        console.warn(`Error fetching blocks ${from}-${to}:`, error.message);
      }
    }

    return { events: allEvents, isToken0, pairContract };
  }, [network, getProvider]);

  const processSwapEventsAccurately = useCallback(async (swapEvents, provider, isToken0, pairAddr, decimals, whitelist) => {
    const whitelistSet = new Set(whitelist.map(addr => addr.toLowerCase()));
    const holders = {};
    let buyVol = 0;
    let sellVol = 0;

    // Get all transactions in batch
    const txPromises = swapEvents.map(ev => provider.getTransaction(ev.transactionHash));
    const transactions = await Promise.all(txPromises);

    swapEvents.forEach((event, idx) => {
      const { amount0In, amount1In, amount0Out, amount1Out } = event.args;
      const tx = transactions[idx];
      
      if (!tx) return;

      const trader = tx.from.toLowerCase();
      
      // Skip whitelisted addresses
      if (whitelistSet.has(trader)) return;

      // Determine if it's a buy or sell based on token position
      const isBuy = isToken0 
        ? (amount0Out > 0n && amount1In > 0n)  // Token0 out, native in = buy
        : (amount1Out > 0n && amount0In > 0n); // Token1 out, native in = buy

      let tokenAmount, nativeAmount;
      
      if (isBuy) {
        // Buy: receiving tokens, spending native
        tokenAmount = isToken0 ? amount0Out : amount1Out;
        nativeAmount = isToken0 ? amount1In : amount0In;
      } else {
        // Sell: sending tokens, receiving native
        tokenAmount = isToken0 ? amount0In : amount1In;
        nativeAmount = isToken0 ? amount1Out : amount0Out;
      }
      
      const tokenAmountNum = Number(tokenAmount);
      const nativeAmountNum = Number(ethers.formatEther(nativeAmount));

      if (!holders[trader]) {
        holders[trader] = {
          address: trader,
          tokenBalance: 0,
          totalBuyWorth: 0,
          totalSellWorth: 0,
          buyCount: 0,
          sellCount: 0,
          lastUpdate: Date.now()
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
    });

    return { holders, buyVol, sellVol };
  }, []);

  const convertHoldersToPurchases = useCallback((holders, currentPrice, decimals, whitelist = []) => {
    const whitelistSet = new Set(whitelist.map(addr => addr.toLowerCase()));
    
    const purchaseList = Object.values(holders)
      .filter(h => {
        // Filter by balance AND not in whitelist
        return h.tokenBalance > 0.0001 && !whitelistSet.has(h.address.toLowerCase());
      })
      .map((h, idx) => {
        const tokenBalanceFormatted = h.tokenBalance / Math.pow(10, decimals);
        const currentWorth = tokenBalanceFormatted * currentPrice;
        
        return {
          id: idx + 1,
          address: h.address,
          balance: tokenBalanceFormatted,
          totalBuyWorth: h.totalBuyWorth,
          totalSellWorth: h.totalSellWorth,
          currentWorth,
          buyCount: h.buyCount,
          sellCount: h.sellCount,
          lastUpdate: h.lastUpdate || Date.now()
        };
      })
      .sort((a, b) => b.lastUpdate - a.lastUpdate);

    return purchaseList;
  }, []);

  const loadData = useCallback(async () => {
    if (!tokenAddress || tokenAddress.length !== 42) {
      showMessage("Invalid token address", "error");
      return;
    }

    setLoading(true);
    setProgress(0);
    setProgressText("Starting...");
    isInitialLoadRef.current = false;

    try {
      setProgressText("Fetching token info...");
      setProgress(10);
      const metadata = await fetchTokenMetadata(tokenAddress);
      if (!metadata) {
        throw new Error("Token not found");
      }
      setTokenInfo(metadata);
      tokenDecimalsRef.current = metadata.decimals;

      setProgressText("Finding pair...");
      setProgress(20);
      const pairAddr = await fetchPairAddress(tokenAddress);
      if (!pairAddr) {
        throw new Error("No trading pair found");
      }
      pairAddressRef.current = pairAddr;
      console.log("Pair address:", pairAddr);

      setProgressText("Getting current block...");
      setProgress(30);
      const provider = getProvider();
      const currentBlock = await provider.getBlockNumber();
      lastBlockRef.current = currentBlock;
      console.log("Current block:", currentBlock);

      setProgressText("Fetching price...");
      setProgress(40);
      const price = await fetchTokenPrice(tokenAddress);
      setCurrentTokenPrice(price);
      console.log("Current price:", price);

      // Find pair creation block
      setProgressText("Finding pair creation...");
      setProgress(50);
      const PAIR_ABI = [
        "function token0() view returns (address)",
        "event Swap(address indexed sender, uint amount0In, uint amount1In, uint amount0Out, uint amount1Out, address indexed to)"
      ];
      const pairContract = new ethers.Contract(pairAddr, PAIR_ABI, provider);
      
      let pairCreationBlock = currentBlock - 50000; // Default fallback
      try {
        let low = 0;
        let high = currentBlock;
        let firstEventBlock = high;
        
        while (low <= high) {
          const mid = Math.floor((low + high) / 2);
          try {
            const events = await pairContract.queryFilter(
              pairContract.filters.Swap(), 
              mid, 
              Math.min(mid + 100, high)
            );
            if (events.length > 0) {
              firstEventBlock = events[0].blockNumber;
              high = mid - 1;
            } else {
              low = mid + 100;
            }
          } catch {
            low = mid + 100;
          }
        }
        pairCreationBlock = Math.max(0, firstEventBlock - 10);
      } catch (error) {
        console.warn("Using fallback creation block:", error.message);
      }

      setProgressText("Fetching swap events...");
      setProgress(60);
      
      const { events: swapEvents, isToken0 } = await fetchSwapEventsFromBlockchain(
        pairAddr,
        tokenAddress,
        pairCreationBlock,
        currentBlock
      );

      console.log(`Fetched ${swapEvents.length} swap events`);

      setProgressText("Processing transactions...");
      setProgress(90);
      const currentWhitelist = getCurrentWhitelist();
      
      const { holders, buyVol, sellVol } = await processSwapEventsAccurately(
        swapEvents,
        provider,
        isToken0,
        pairAddr,
        metadata.decimals,
        currentWhitelist
      );

      console.log(`Processed: ${Object.keys(holders).length} holders, Buy: ${buyVol.toFixed(4)}, Sell: ${sellVol.toFixed(4)}`);

      holderDataRef.current = holders;
      totalBuyVolumeRef.current = buyVol;
      totalSellVolumeRef.current = sellVol;
      setTotalBuyVolume(buyVol);
      setTotalSellVolume(sellVol);

      const purchaseList = convertHoldersToPurchases(holders, price, metadata.decimals, currentWhitelist);
      setPurchases(purchaseList);

      setProgress(100);
      setProgressText("Complete!");
      showMessage(`✅ Loaded ${purchaseList.length} holders`, "success");
      
      isInitialLoadRef.current = true;
      setLastUpdateTime(new Date());

      setTimeout(() => {
        setProgress(0);
        setProgressText("");
      }, 2000);

    } catch (error) {
      console.error("Error loading data:", error);
      showMessage(`❌ ${error.message}`, "error");
      isInitialLoadRef.current = false;
    } finally {
      setLoading(false);
    }
  }, [tokenAddress, showMessage, fetchTokenMetadata, fetchPairAddress, fetchTokenPrice, fetchSwapEventsFromBlockchain, processSwapEventsAccurately, convertHoldersToPurchases, getProvider, getCurrentWhitelist]);

  const autoRefreshData = useCallback(async () => {
    if (!isInitialLoadRef.current || !tokenAddress || !pairAddressRef.current) {
      return;
    }

    console.log('[Auto-refresh] Checking for new swaps...');
    setIsAutoUpdating(true);

    try {
      const provider = getProvider();
      const currentBlock = await provider.getBlockNumber();

      if (currentBlock <= lastBlockRef.current) {
        console.log('[Auto-refresh] No new blocks');
        
        const price = await fetchTokenPrice(tokenAddress);
        setCurrentTokenPrice(price);
        const whitelist = getCurrentWhitelist();
        const updatedList = convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist);
        setPurchases(updatedList);
        setLastUpdateTime(new Date());
        setIsAutoUpdating(false);
        return;
      }

      console.log(`[Auto-refresh] Checking blocks ${lastBlockRef.current + 1} to ${currentBlock}`);

      const price = await fetchTokenPrice(tokenAddress);
      setCurrentTokenPrice(price);

      const PAIR_ABI = [
        "function token0() view returns (address)",
        "event Swap(address indexed sender, uint amount0In, uint amount1In, uint amount0Out, uint amount1Out, address indexed to)"
      ];
      
      const pairContract = new ethers.Contract(pairAddressRef.current, PAIR_ABI, provider);

      const swapEvents = await pairContract.queryFilter(
        pairContract.filters.Swap(),
        lastBlockRef.current + 1,
        currentBlock
      );

      if (swapEvents.length === 0) {
        console.log('[Auto-refresh] No new swaps');
        lastBlockRef.current = currentBlock;
        
        const whitelist = getCurrentWhitelist();
        const updatedList = convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist);
        setPurchases(updatedList);
        setLastUpdateTime(new Date());
        setIsAutoUpdating(false);
        return;
      }

      console.log(`[Auto-refresh] Processing ${swapEvents.length} new swaps`);
      const whitelist = getCurrentWhitelist();
      const { holders: newHolders, buyVol, sellVol } = await processSwapEventsAccurately(
        swapEvents,
        provider,
        isToken0Ref.current,
        pairAddressRef.current,
        tokenDecimalsRef.current,
        whitelist
      );

      // Merge new data with existing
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

      const updatedList = convertHoldersToPurchases(holderDataRef.current, price, tokenDecimalsRef.current, whitelist);
      
      const previousAddresses = new Set(purchases.map(p => p.address));
      updatedList.forEach(purchase => {
        if (!previousAddresses.has(purchase.address)) {
          purchase.isNew = true;
          setTimeout(() => {
            setPurchases(prev =>
              prev.map(p =>
                p.address === purchase.address ? { ...p, isNew: false } : p
              )
            );
          }, 10000);
        }
      });

      setPurchases(updatedList);
      lastBlockRef.current = currentBlock;
      setLastUpdateTime(new Date());

      const newHoldersCount = updatedList.filter(p => p.isNew).length;
      if (newHoldersCount > 0) {
        showMessage(`✨ ${newHoldersCount} new holder(s) detected!`, "success");
      }

      console.log(`[Auto-refresh] Updated to block ${currentBlock}`);

    } catch (error) {
      console.error('[Auto-refresh] Error:', error);
    } finally {
      setIsAutoUpdating(false);
    }
  }, [tokenAddress, getProvider, fetchTokenPrice, getCurrentWhitelist, convertHoldersToPurchases, processSwapEventsAccurately, purchases, showMessage]);

  useEffect(() => {
    if (tokenAddress) {
      loadData();
    }
  }, [tokenAddress, network, loadData]);

  useEffect(() => {
    if (!isInitialLoadRef.current || !tokenAddress) {
      return;
    }

    const interval = setInterval(() => {
      autoRefreshData();
    }, 10000);

    return () => clearInterval(interval);
  }, [tokenAddress, autoRefreshData]);

  const handleOk = () => {
    const addresses = whitelistText
      .split(/[\n,\s]+/)
      .map((addr) => addr.trim().toLowerCase())
      .filter((addr) => addr.length === 42 && addr.startsWith("0x"));
  
    if (addresses.length === 0) {
      showMessage("No valid addresses", "warning");
      return;
    }
  
    if (whitelistChain === "BSC") {
      setWhitelistsBSC(prev => [...new Set([...prev, ...addresses])]);
    } else if (whitelistChain === "ETH") {
      setWhitelistsETH(prev => [...new Set([...prev, ...addresses])]);
    } else {
      setWhitelistsXPL(prev => [...new Set([...prev, ...addresses])]);
    }
    
    setOpen(false);
    setWhitelistText("");
    showMessage(`✅ Added ${addresses.length} to ${whitelistChain}`, "success");
    
    if (whitelistChain === network && tokenAddress) {
      setTimeout(() => loadData(), 100);
    }
  };

  const clearWhitelist = () => {
    if (clearChain === "BSC") {
      setWhitelistsBSC([]);
    } else if (clearChain === "ETH") {
      setWhitelistsETH([]);
    } else {
      setWhitelistsXPL([]);
    }
    
    setClearModalOpen(false);
    showMessage(`${clearChain} whitelist cleared`, "success");
    
    if (clearChain === network && tokenAddress) {
      setTimeout(() => loadData(), 100);
    }
  };

  const formatNumber = (num) => {
    if (!num) return "0.0000";
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 4
    }).format(num);
  };

  const calculateIncome = () => totalBuyVolume - totalSellVolume;

  return (
    <div className="py-4 px-6 rounded-sm shadow-sm bg-[#142028] my-8">
      <style>{`
        @keyframes slideInFromTop {
          0% { transform: translateY(-20px); opacity: 0; }
          100% { transform: translateY(0); opacity: 1; }
        }
      `}</style>
      
      <div className="fixed top-4 right-4 z-50 space-y-2">
        {messageQueue.map(msg => (
          <div
            key={msg.id}
            className={`px-4 py-3 rounded-lg shadow-lg ${
              msg.type === 'success' ? 'bg-green-500' :
              msg.type === 'error' ? 'bg-red-500' :
              msg.type === 'info' ? 'bg-blue-500' : 'bg-yellow-500'
            } text-white`}
          >
            {msg.text}
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div className="flex items-center gap-3">
          <h1 className="text-white text-4xl font-serif">Buyer List</h1>
          {isAutoUpdating && (
            <div className="flex items-center gap-2 px-3 py-1 bg-blue-500 bg-opacity-20 rounded-lg">
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-400"></div>
              <span className="text-blue-400 text-sm">Updating...</span>
            </div>
          )}
          {lastUpdateTime && !isAutoUpdating && (
            <div className="text-gray-400 text-xs">
              Last update: {lastUpdateTime.toLocaleTimeString()}
            </div>
          )}
        </div>
        {tokenInfo && (
          <p className="text-gray-400 text-2xl mt-2">
            {tokenInfo.name} ({tokenInfo.symbol})
          </p>
        )}

        <div className="text-right">
          <label className="text-gray-400 text-sm block">Income ({nativeToken})</label>
          <span className={`text-2xl font-mono font-bold ${calculateIncome() >= 0 ? 'text-green-400' : 'text-red-400'}`}>
            {loading ? (
              <div className="flex flex-col items-end">
                <span className="text-yellow-400 text-sm">{progressText}</span>
                {progress > 0 && (
                  <>
                    <div className="w-32 h-2 bg-gray-700 rounded-full mt-1 overflow-hidden">
                      <div 
                        className="h-full bg-yellow-400 transition-all duration-300"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <span className="text-yellow-400 text-xs mt-1">{Math.round(progress)}%</span>
                  </>
                )}
              </div>
            ) : (
              `${calculateIncome() >= 0 ? '+' : ''}${formatNumber(calculateIncome())}`
            )}
          </span>
        </div>
        
        <div className="flex gap-2">
          <button
            className="px-4 py-2 bg-green-500 hover:brightness-95 transition-all rounded-lg text-white font-semibold"
            onClick={() => setOpen(true)}
          >
            Whitelist
          </button>
          <button
            onClick={() => {
              setClearChain(network);
              setClearModalOpen(true);
            }}
            className="px-3 py-2 bg-red-500 hover:brightness-95 transition-all rounded-lg text-white font-semibold text-sm"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="bg-[#143038] rounded-lg overflow-x-auto">
        <table className="table-auto w-full">
          <thead>
            <tr className="border-b border-[#25343f] bg-[#1a2830]">
              <th className="text-left text-white py-4 px-4">No</th>
              <th className="text-left text-white px-4">Address</th>
              <th className="text-left text-white px-4">Balance ({tokenInfo?.symbol || "Token"})</th>
              <th className="text-left text-white px-4">Total Buy Worth ({nativeToken})</th>
              <th className="text-left text-white px-4">Total Sell Worth ({nativeToken})</th>
              <th className="text-left text-white px-4">Current Worth ({nativeToken})</th>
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
                  ) : (
                    "Enter a token address to load buy data"
                  )}
                </td>
              </tr>
            ) : (
              purchases.map((purchase, index) => (
                <tr
                  key={purchase.id}
                  className={`border-b border-[#25343f] hover:bg-[#1a2830] transition-all ${
                    purchase.isNew ? "bg-green-900 bg-opacity-30" : ""
                  }`}
                  style={{
                    animation: purchase.isNew ? 'slideInFromTop 0.5s ease-out' : 'none'
                  }}
                >
                  <td className="text-white py-4 px-4">{index + 1}</td>
                  <td className="text-white font-mono text-sm px-4">
                    <div className="flex flex-col">
                      <a
                        href={`https://${network === "BSC" ? "bscscan.com" : network === "ETH" ? "etherscan.io" : "astar.subscan.io"}/address/${purchase.address}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="hover:text-blue-400 transition-colors"
                      >
                        {purchase.address.slice(0, 6)}...{purchase.address.slice(-4)}
                        {purchase.isNew && <span className="ml-2 text-green-400 text-xs font-bold">NEW</span>}
                      </a>
                      <span className="text-gray-400 text-xs mt-1">
                        (Buy:{purchase.buyCount}, Sell:{purchase.sellCount})
                      </span>
                    </div>
                  </td>
                  <td className="text-white px-4">{formatNumber(purchase.balance)}</td>
                  <td className="text-red-400 font-semibold px-4">{formatNumber(purchase.totalBuyWorth)}</td>
                  <td className="text-green-400 font-semibold px-4">{formatNumber(purchase.totalSellWorth)}</td>
                  <td className="text-blue-400 font-semibold px-4">{formatNumber(purchase.currentWorth)}</td>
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
            <textarea
              rows={4}
              placeholder="Enter wallet addresses (separated by commas, spaces, or new lines)..."
              className="border rounded-xl py-2 px-2.5 text-sm bg-[#23323c] placeholder:text-[#3a4956] border-[#3a4956] w-full outline-none mt-2 h-60 text-white"
              value={whitelistText}
              onChange={(e) => setWhitelistText(e.target.value)}
            />
            
            <div className="mt-3">
              <label className="text-sm text-gray-400 block mb-2">Select Chain:</label>
              <select
                value={whitelistChain}
                onChange={(e) => setWhitelistChain(e.target.value)}
                className="w-full px-3 py-2 bg-[#23323c] border border-[#3a4956] rounded-lg text-white outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="BSC">BSC</option>
                <option value="ETH">ETH</option>
                <option value="XPL">XPL</option>
              </select>
            </div>
            
            <div className="text-xs text-gray-400 mt-3">
              💾 Current {whitelistChain}: {
                whitelistChain === "BSC" ? whitelistsBSC.length :
                whitelistChain === "ETH" ? whitelistsETH.length :
                whitelistsXPL.length
              } address(es)
            </div>
            
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => {
                  setOpen(false);
                  setWhitelistText("");
                }}
                className="px-4 py-2 bg-gray-600 text-white hover:bg-gray-500 rounded"
              >
                Cancel
              </button>
              <button
                onClick={handleOk}
                className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded"
              >
                OK
              </button>
            </div>
          </div>
        </div>
      )}

      {clearModalOpen && (
        <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-60 z-50">
          <div className="bg-[#1e2a35] text-white rounded-2xl shadow-lg w-full max-w-md p-6">
            <h2 className="text-2xl font-semibold mb-4 text-center">Clear Whitelist</h2>
            
            <div className="mt-3">
              <label className="text-sm text-gray-400 block mb-2">Select Chain:</label>
              <select
                value={clearChain}
                onChange={(e) => setClearChain(e.target.value)}
                className="w-full px-3 py-2 bg-[#23323c] border border-[#3a4956] rounded-lg text-white outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="BSC">BSC</option>
                <option value="ETH">ETH</option>
                <option value="XPL">XPL</option>
              </select>
            </div>
            
            <div className="text-xs text-gray-400 mt-3">
              💾 Current {clearChain}: {
                clearChain === "BSC" ? whitelistsBSC.length :
                clearChain === "ETH" ? whitelistsETH.length :
                whitelistsXPL.length
              } address(es)
            </div>
            
            <div className="text-sm text-yellow-400 mt-4 p-3 bg-yellow-900 bg-opacity-20 rounded-lg">
              ⚠️ This will delete all {clearChain} whitelist addresses
            </div>
            
            <div className="flex justify-end gap-3 mt-6">
              <button
                onClick={() => setClearModalOpen(false)}
                className="px-4 py-2 bg-gray-600 text-white hover:bg-gray-500 rounded"
              >
                Cancel
              </button>
              <button
                onClick={clearWhitelist}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded"
              >
                Clear
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PurchaseList;