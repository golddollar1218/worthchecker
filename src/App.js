import React, { useState } from 'react';
import Navbar from './components/Navbar';
import Purchase from './components/Purchase';

function App() {
  const [tokenAddress, setTokenAddress] = useState('');
  const [network, setNetwork] = useState('BSC');

  return (
    <div className="App">
      <Navbar 
        tokenAddress={tokenAddress}
        onTokenAddressChange={setTokenAddress}
        onNetworkChange={setNetwork}
      />
      <Purchase 
        tokenAddress={tokenAddress}
        network={network}
      />
    </div>
  );
}

export default App;
