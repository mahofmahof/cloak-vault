// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ConfidentialStablecoin} from "./ConfidentialStablecoin.sol";

/// @title SealedOTCDesk
/// @notice Homomorphic Sealed-Bid OTC DarkPool on BNB Smart Chain Testnet (Zama FHE).
///         Makers post offers with encrypted reserve price & encrypted size (`euint64`).
///         Takers submit encrypted bids; settlement executes branchlessly under FHE
///         (`FHE.ge(bidPrice, reservePrice)`) without leaking reserve prices or losing bids.
contract SealedOTCDesk is ZamaBscConfig {
    ConfidentialStablecoin public immutable token;

    struct Offer {
        address maker;
        string assetSymbol;
        euint64 encryptedSize;
        euint64 encryptedReservePrice;
        ebool settled;
        address lastBidder;
        uint32 bidCount;
        bool open;
    }

    uint256 public nextOfferId = 1;
    mapping(uint256 => Offer) private _offers;

    event OfferCreated(uint256 indexed offerId, address indexed maker, string assetSymbol);
    event SealedBidEvaluated(uint256 indexed offerId, address indexed bidder, uint32 bidIndex);
    event OfferClosed(uint256 indexed offerId, address indexed maker);

    error ZeroAddress();
    error OfferNotOpen();
    error OnlyMaker();

    constructor(address _token) {
        if (_token == address(0)) revert ZeroAddress();
        token = ConfidentialStablecoin(_token);
    }

    /// @notice Maker creates an OTC offer with client-encrypted size and reserve price.
    function createOffer(
        string calldata assetSymbol,
        externalEuint64 encryptedSize,
        externalEuint64 encryptedReservePrice,
        bytes calldata inputProof
    ) external returns (uint256 offerId) {
        euint64 size = FHE.fromExternal(encryptedSize, inputProof);
        euint64 reservePrice = FHE.fromExternal(encryptedReservePrice, inputProof);
        return _storeOffer(msg.sender, assetSymbol, size, reservePrice);
    }

    /// @notice Testnet demo helper: encrypts size & reserve price on-chain into `euint64` handles.
    function createOfferPlain(
        string calldata assetSymbol,
        uint64 sizeAmount,
        uint64 reservePriceAmount
    ) external returns (uint256 offerId) {
        return _storeOffer(
            msg.sender,
            assetSymbol,
            FHE.asEuint64(sizeAmount),
            FHE.asEuint64(reservePriceAmount)
        );
    }

    function _storeOffer(
        address maker,
        string calldata assetSymbol,
        euint64 size,
        euint64 reservePrice
    ) internal returns (uint256 offerId) {
        offerId = nextOfferId++;
        ebool notSettled = FHE.asEbool(false);

        Offer storage o = _offers[offerId];
        o.maker = maker;
        o.assetSymbol = assetSymbol;
        o.encryptedSize = size;
        o.encryptedReservePrice = reservePrice;
        o.settled = notSettled;
        o.open = true;

        FHE.allowThis(size);
        FHE.allow(size, maker);
        FHE.allowThis(reservePrice);
        FHE.allow(reservePrice, maker);
        FHE.allowThis(notSettled);
        FHE.allow(notSettled, maker);

        emit OfferCreated(offerId, maker, assetSymbol);
    }

    /// @notice Taker submits a client-encrypted bid; executes branchless FHE match & settlement.
    function submitSealedBid(
        uint256 offerId,
        externalEuint64 encryptedBidPrice,
        bytes calldata inputProof
    ) external {
        euint64 bidPrice = FHE.fromExternal(encryptedBidPrice, inputProof);
        _evaluateBid(offerId, msg.sender, bidPrice);
    }

    /// @notice Testnet demo helper for sealed-bid evaluation.
    function submitSealedBidPlain(uint256 offerId, uint64 bidPriceAmount) external {
        _evaluateBid(offerId, msg.sender, FHE.asEuint64(bidPriceAmount));
    }

    function _evaluateBid(uint256 offerId, address bidder, euint64 bidPrice) internal {
        Offer storage o = _offers[offerId];
        if (!o.open) revert OfferNotOpen();

        // Match only if offer is not yet settled AND bidPrice >= reservePrice (all encrypted!)
        ebool stillAvailable = FHE.not(o.settled);
        ebool meetsReserve = FHE.ge(bidPrice, o.encryptedReservePrice);
        ebool didFill = FHE.and(stillAvailable, meetsReserve);

        euint64 payout = FHE.select(didFill, o.encryptedSize, FHE.asEuint64(0));
        FHE.allowTransient(payout, address(token));
        token.operatorTransferEncrypted(o.maker, bidder, payout);

        o.settled = FHE.or(o.settled, didFill);
        o.lastBidder = bidder;
        o.bidCount += 1;

        FHE.allowThis(o.settled);
        FHE.allow(o.settled, o.maker);
        FHE.allow(o.settled, bidder);

        emit SealedBidEvaluated(offerId, bidder, o.bidCount);
    }

    function closeOffer(uint256 offerId) external {
        Offer storage o = _offers[offerId];
        if (o.maker != msg.sender) revert OnlyMaker();
        o.open = false;
        emit OfferClosed(offerId, msg.sender);
    }

    function getOfferMeta(uint256 offerId)
        external
        view
        returns (address maker, string memory assetSymbol, address lastBidder, uint32 bidCount, bool open)
    {
        Offer storage o = _offers[offerId];
        return (o.maker, o.assetSymbol, o.lastBidder, o.bidCount, o.open);
    }

    function getOfferHandles(uint256 offerId)
        external
        view
        returns (euint64 encryptedSize, euint64 encryptedReservePrice, ebool settled)
    {
        Offer storage o = _offers[offerId];
        return (o.encryptedSize, o.encryptedReservePrice, o.settled);
    }
}
