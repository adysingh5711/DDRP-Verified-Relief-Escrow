/**
 * Offline fallback for party names (D1: no on-chain party registry).
 * The UI resolves live ENS first (wagmi useEnsName, pinned to Sepolia,
 * D11); this map only fills in when that lookup comes back empty, and
 * addresses that resolve neither way get an "unverified" badge instead of
 * an invented name.
 */
export const PARTIES: Record<string, { name: string; ensSubname: string; role: string }> = {
  "0x442998fEDFF61166896E9b0478be24cBC3ce0638": {
    name: "Deployer",
    ensSubname: "deployer.ddrp-demo.eth",
    role: "deployer",
  },
  "0x2b1D5e94466CB6Bc2852b949694855CF34639B08": {
    name: "CSR Fund (Funder)",
    ensSubname: "funder.ddrp-demo.eth",
    role: "funder",
  },
  "0xdea64bA6C5882Ac4d89578C05cF72ec591eBFf31": {
    name: "Relief NGO",
    ensSubname: "ngo.ddrp-demo.eth",
    role: "ngo",
  },
  "0xAb9B64B3bA27E2f17F98610fDF60c80d85A9fa1F": {
    name: "Field Volunteer",
    ensSubname: "volunteer.ddrp-demo.eth",
    role: "volunteer",
  },
  "0xca24279bcd3a529B9eA2Eb197dbFD4E27725f434": {
    name: "Camp 12",
    ensSubname: "camp-12.ddrp-demo.eth",
    role: "camp",
  },
};

export function partyFor(address?: string | null) {
  if (!address) return undefined;
  return PARTIES[address];
}
