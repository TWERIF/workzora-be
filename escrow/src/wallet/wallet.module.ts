import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { MonobankModule } from "../common/monobank.module";
import { DepositsService } from "./deposits.service";
import { Deposit } from "./entities/deposit.entity";
import { WalletTransaction } from "./entities/wallet-transaction.entity";
import { Wallet } from "./entities/wallet.entity";
import { Withdrawal } from "./entities/withdrawal.entity";
import { ExchangeRateService } from "./exchange-rate.service";
import { WalletController } from "./wallet.controller";
import { WalletService } from "./wallet.service";

@Module({
    imports: [TypeOrmModule.forFeature([Wallet, WalletTransaction, Withdrawal, Deposit]), MonobankModule],
    providers: [WalletService, DepositsService, ExchangeRateService],
    controllers: [WalletController],
    exports: [WalletService, DepositsService],
})
export class WalletModule { }
